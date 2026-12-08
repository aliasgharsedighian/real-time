import { presenceView } from './presence.service';

describe('presence privacy projection', () => {
  const now = Date.UTC(2026, 10, 5);
  const day = 86_400_000;
  const user = (age: number, showLastSeen = false) => ({
    id: 2,
    lastSeenAt: new Date(now - age),
    profile: { showLastSeen },
  });
  it('returns the same private projection whether connected or disconnected', () => {
    for (const online of [true, false]) {
      expect(presenceView(user(day), online)).toEqual({
        userId: 2,
        online: null,
        lastSeenAt: null,
        lastSeen: null,
      });
    }
    expect(presenceView(user(day, true), true)).toEqual({
      userId: 2,
      online: true,
      lastSeenAt: null,
      lastSeen: null,
    });
  });
  it('returns an exact time only when allowed and handles accounts without history', () => {
    expect(presenceView(user(day, true), false).lastSeenAt).toBe(
      new Date(now - day).toISOString(),
    );
    expect(presenceView(user(day, true), false, false)).toEqual({
      userId: 2,
      online: null,
      lastSeenAt: null,
      lastSeen: null,
    });
    expect(
      presenceView(
        { id: 2, profile: null, lastSeenAt: null },
        false,
      ),
    ).toEqual({
      userId: 2,
      online: false,
      lastSeenAt: null,
      lastSeen: null,
    });
  });
});
