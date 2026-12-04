import { ChatModule } from '../../gateway/chat/chat.module';
import { Module } from '@nestjs/common';
import { FilesUploadController, QuotaUploadInterceptor } from './files-upload.controller';
import { FilesUploadService } from './files-upload.service';
import { MediaProcessorService } from './media-processor.service';

@Module({
  imports: [ChatModule],
  controllers: [FilesUploadController],
  providers: [FilesUploadService, MediaProcessorService, QuotaUploadInterceptor],
  exports: [FilesUploadService, MediaProcessorService],
})
export class FilesUploadModule {}
