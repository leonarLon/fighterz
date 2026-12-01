import { describe, expect, it } from 'vitest';
import { currentWeekDays, streakProgress, summarizeAttendance } from './index';

const row = (userId: string, art: string, at: string) => ({ userId, username: userId, displayName: userId.toUpperCase(), avatarPath: null, martialArtName: art, trainedAt: at });

describe('frequência', () => {
  it('agrupa por aluno e por modalidade, mais frequentes primeiro', () => {
    const s = summarizeAttendance([
      row('ana', 'Jiu-Jitsu', '2026-11-20T22:00:00Z'),
      row('ana', 'Jiu-Jitsu', '2026-11-25T22:00:00Z'),
      row('ana', 'Muay Thai', '2026-11-22T12:00:00Z'),
      row('bia', 'Muay Thai', '2026-11-26T22:00:00Z'),
    ]);
    expect(s.total).toBe(4);
    expect(s.students.map((x) => [x.username, x.count])).toEqual([['ana', 3], ['bia', 1]]);
    expect(s.students[0]!.lastAt).toBe('2026-11-25T22:00:00Z');
    expect(s.students[0]!.arts[0]).toEqual({ name: 'Jiu-Jitsu', count: 2 });
    expect(s.arts).toEqual([{ name: 'Muay Thai', count: 2 }, { name: 'Jiu-Jitsu', count: 2 }].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
  });

  it('semana de segunda a domingo no horário de Brasília', () => {
    // Domingo 29/11/2026, 10:00 em Brasília.
    const now = new Date('2026-11-29T13:00:00Z');
    const days = currentWeekDays(['2026-11-23T23:30:00Z', '2026-11-24T02:00:00Z', '2026-11-29T12:00:00Z'], now);
    expect(days.map((d) => d.date)).toEqual(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']);
    // 23/11 20:30 e 23/11 23:00 (Brasília) caem na segunda.
    expect(days[0]!.count).toBe(2);
    expect(days[6]).toMatchObject({ count: 1, isToday: true, weekday: 0 });
  });
});

describe("streakProgress", () => {
  it("conta quantas faltam até o foguinho", () => {
    expect(streakProgress(0)).toEqual({ onFire: false, remaining: 10, ratio: 0 });
    expect(streakProgress(7)).toEqual({ onFire: false, remaining: 3, ratio: 0.7 });
  });
  it("com 10 ou mais tem foguinho", () => {
    expect(streakProgress(10)).toEqual({ onFire: true, remaining: 0, ratio: 1 });
    expect(streakProgress(25).ratio).toBe(1);
  });
  it("ignora valores inválidos", () => {
    expect(streakProgress(-3).remaining).toBe(10);
  });
});
