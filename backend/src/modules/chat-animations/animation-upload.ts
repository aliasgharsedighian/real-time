import { BadRequestException, PayloadTooLargeException, ServiceUnavailableException } from '@nestjs/common';
import type { ChatAnimationKind } from '@prisma/client';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';
import * as ffmpegModule from 'ffmpeg-static';
import * as ffprobe from '@ffprobe-installer/ffprobe';
import type sharpType from 'sharp';

const sharp: typeof sharpType = require('sharp');
const ffmpegPath = ffmpegModule as unknown as string | null;
const run = promisify(execFile);
export const maxAnimationBytes = 8 * 1024 * 1024;
const maxTgsBytes = 256 * 1024;
const maxVectorLayers = 240;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stickerVector(data: Buffer) {
  if (data.length > maxTgsBytes) throw new Error('TGS file too large');
  const raw = gunzipSync(data, { maxOutputLength: 1024 * 1024 });
  const sticker: unknown = JSON.parse(raw.toString('utf8'));
  if (!isRecord(sticker) || typeof sticker.v !== 'string')
    throw new Error('Invalid vector animation');
  const { w, h, ip, op, fr } = sticker;
  if (typeof w !== 'number' || typeof h !== 'number' || !Number.isInteger(w) ||
      !Number.isInteger(h) || w < 1 || h < 1 || w > 512 || h > 512 ||
      typeof ip !== 'number' || typeof op !== 'number' || typeof fr !== 'number' ||
      !Number.isFinite(ip) || !Number.isFinite(op) || !Number.isFinite(fr) ||
      Math.abs(ip) > 600 || Math.abs(op) > 600 || fr < 1 || fr > 60 || op <= ip ||
      (op - ip) / fr > 6)
    throw new Error('Invalid vector duration or dimensions');

  const assets = new Map<string, unknown>();
  const definitions = sticker.assets ?? [];
  if (!Array.isArray(definitions) || definitions.length > 32 || sticker.fonts || sticker.chars)
    throw new Error('Unsupported vector assets');
  for (const asset of definitions) {
    if (!isRecord(asset) || typeof asset.id !== 'string' || assets.has(asset.id) ||
        !Array.isArray(asset.layers) || 'p' in asset || 'u' in asset)
      throw new Error('External or invalid vector asset');
    assets.set(asset.id, asset.layers);
  }

  // Bound expansion and reject layer/asset cycles before passing data to the player.
  let layerCount = 0;
  function checkLayers(layers: unknown, path: Set<string>) {
    if (!Array.isArray(layers) || path.size > 12) throw new Error('Invalid vector layers');
    const parents = new Map<number, number>();
    for (const layer of layers) {
      if (++layerCount > maxVectorLayers || !isRecord(layer) ||
          typeof layer.ty !== 'number' || ![0, 1, 3, 4].includes(layer.ty) || layer.ef)
        throw new Error('Unsupported vector layer');
      if (typeof layer.ind === 'number' && typeof layer.parent === 'number')
        parents.set(layer.ind, layer.parent);
      if (layer.ty === 0) {
        const id = layer.refId;
        if (typeof id !== 'string' || path.has(id) || !assets.has(id))
          throw new Error('Invalid precomposition');
        checkLayers(assets.get(id), new Set([...path, id]));
      }
    }
    for (const start of parents.keys()) {
      const seen = new Set<number>();
      let next: number | undefined = start;
      while (next !== undefined) {
        if (seen.has(next)) throw new Error('Cyclic layer parents');
        seen.add(next);
        next = parents.get(next);
      }
    }
  }
  checkLayers(sticker.layers, new Set());
  for (const [id, layers] of assets) checkLayers(layers, new Set([id]));

  const nodes = [{ value: sticker as unknown, depth: 0 }];
  while (nodes.length) {
    const { value, depth } = nodes.pop()!;
    if (depth > 48 || (typeof value === 'number' && !Number.isFinite(value)))
      throw new Error('Invalid vector geometry');
    if (Array.isArray(value)) {
      for (const entry of value) nodes.push({ value: entry, depth: depth + 1 });
    } else if (isRecord(value)) {
      for (const [key, entry] of Object.entries(value)) {
        if (['__proto__', 'prototype', 'constructor'].includes(key) ||
            (key === 'x' && typeof entry === 'string'))
          throw new Error('Unsupported vector expression');
        nodes.push({ value: entry, depth: depth + 1 });
      }
    }
  }
  return { data, mimeType: 'application/x-tgsticker' };
}

async function encodeClip(data: Buffer, format: string, isSticker: boolean) {
  const dir = await mkdtemp(join(tmpdir(), 'batgram-animation-'));
  try {
    const input = join(dir, 'input');
    const output = join(dir, isSticker ? 'sticker.webp' : 'animation.mp4');
    await writeFile(input, data);
    const { stdout } = await run(process.env.FFPROBE_PATH || ffprobe.path, [
      '-v', 'error', '-protocol_whitelist', 'file,pipe', '-f', format,
      '-select_streams', 'v:0', '-show_entries',
      'stream=codec_name,width,height:format=duration', '-of', 'json', input,
    ], { timeout: 10_000, maxBuffer: 128 * 1024 });
    const metadata = JSON.parse(stdout) as {
      streams?: { codec_name: string; width: number; height: number }[];
      format?: { duration: string };
    };
    const stream = metadata.streams?.[0];
    const duration = Number(metadata.format?.duration);
    if (!stream || !stream.width || !stream.height || stream.width * stream.height > 3840 * 2160 ||
        !Number.isFinite(duration) || duration <= 0 || duration > (isSticker ? 6 : 15) ||
        (isSticker && !['vp8', 'vp9'].includes(stream.codec_name)))
      throw new Error('Invalid clip duration or dimensions');

    await run(process.env.FFMPEG_PATH || ffmpegPath || 'ffmpeg', [
      '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file,pipe',
      '-threads', '2', '-f', format,
      ...(isSticker ? ['-c:v', stream.codec_name === 'vp9' ? 'libvpx-vp9' : 'libvpx'] : []),
      '-i', input, '-map', '0:v:0', '-an', '-map_metadata', '-1', '-map_chapters', '-1',
      '-filter_threads', '2', '-threads', '2',
      '-vf', "fps=24,scale=w='min(512,iw)':h='min(512,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
      ...(isSticker
        ? ['-c:v', 'libwebp_anim', '-quality', '75', '-loop', '0']
        : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-pix_fmt', 'yuv420p',
           '-maxrate', '2M', '-bufsize', '4M', '-movflags', '+faststart']),
      output,
    ], { timeout: 45_000, maxBuffer: 128 * 1024 });
    const { size } = await stat(output);
    if (!size || size > maxAnimationBytes) throw new Error('Encoded clip too large');
    return {
      data: await readFile(output),
      mimeType: isSticker ? 'image/webp' : 'video/mp4',
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function renderAnimationPreview(data: Buffer, mimeType: string) {
  if (mimeType === 'application/x-tgsticker') return { data, mimeType };
  if (mimeType === 'image/webp') {
    const { pages = 1 } = await sharp(data).metadata();
    const frame = await sharp(data, { page: Math.floor(pages / 2) })
      .resize(128, 128, { fit: 'inside', withoutEnlargement: true })
      .png().timeout({ seconds: 5 }).toBuffer();
    return { data: frame, mimeType: 'image/png' };
  }
  if (mimeType !== 'video/mp4') throw new Error('Unsupported preview media');

  const dir = await mkdtemp(join(tmpdir(), 'batgram-animation-preview-'));
  try {
    const input = join(dir, 'animation.mp4');
    await writeFile(input, data);
    const { stdout } = await run(process.env.FFMPEG_PATH || ffmpegPath || 'ffmpeg', [
      '-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe',
      '-threads', '1', '-f', 'mov', '-i', input, '-map', '0:v:0',
      '-filter_threads', '1', '-vf', 'thumbnail=12,scale=128:128:force_original_aspect_ratio=decrease',
      '-frames:v', '1', '-c:v', 'png', '-threads', '1', '-f', 'image2pipe', 'pipe:1',
    ], { encoding: 'buffer', timeout: 5_000, maxBuffer: 128 * 1024 });
    if (!stdout.length) throw new Error('Missing video preview frame');
    return { data: stdout, mimeType: 'image/png' };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function prepareAnimation(file: Express.Multer.File | undefined, kind: ChatAnimationKind) {
  if (!file?.buffer.length)
    throw new BadRequestException('Choose a non-empty animation.');
  if (file.size > maxAnimationBytes)
    throw new PayloadTooLargeException('Choose an animation up to 8 MiB.');
  const data = file.buffer;
  const extension = extname(file.originalname).toLowerCase();
  try {
    if (kind === 'STICKER' && extension === '.tgs') return stickerVector(data);
    if (kind === 'STICKER' && extension === '.webp') {
      const image = sharp(data, { animated: true, limitInputPixels: 40_000_000, failOn: 'warning' });
      const info = await image.metadata();
      if (info.format !== 'webp' || (info.pages || 1) > 360 ||
          (info.delay?.reduce((sum, delay) => sum + delay, 0) ?? 0) > 6000)
        throw new Error('Invalid WebP sticker');
      const encoded = await image.resize(512, 512, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80, loop: 0 }).timeout({ seconds: 15 }).toBuffer();
      if (encoded.length > maxAnimationBytes) throw new Error('Encoded sticker too large');
      return { data: encoded, mimeType: 'image/webp' };
    }
    if (extension === '.webm' && data.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])))
      return await encodeClip(data, 'matroska', kind === 'STICKER');
    if (kind === 'GIF' && extension === '.mp4' && data.toString('ascii', 4, 8) === 'ftyp')
      return await encodeClip(data, 'mov', false);
    if (kind === 'GIF' && extension === '.gif' && /^GIF8[79]a$/.test(data.toString('ascii', 0, 6)))
      return await encodeClip(data, 'gif', false);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      throw new ServiceUnavailableException('Animation processing is unavailable.', { cause: error });
  }
  throw new BadRequestException(kind === 'STICKER'
    ? 'Invalid sticker. Choose a TGS, WebM, or WebP up to 6 seconds.'
    : 'Invalid GIF. Choose a GIF, MP4, or WebM up to 15 seconds.');
}
