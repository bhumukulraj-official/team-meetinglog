import { describe, expect, it } from 'vitest';
import { validateCreateCallInput, validateUpdateCallInput } from '@/domain/calls/validators';

describe('ML-F1-F call record validator rules', () => {
  const validInput = {
    contactLabel: 'Acme Synthetic Corp',
    participants: 'Rohan, Priya',
    calledAt: '2026-12-05T10:30:00.000Z',
    timeZone: 'Asia/Kolkata',
    notes: 'Typed summary of discovery call.',
    outcome: 'Send bounded scope',
  };

  it('accepts valid typed call input and normalizes calledAt to UTC ISO', () => {
    const parsed = validateCreateCallInput(validInput, 'Asia/Kolkata');
    expect(parsed.contactLabel).toBe('Acme Synthetic Corp');
    expect(parsed.timeZone).toBe('Asia/Kolkata');
    expect(parsed.calledAt.toISOString()).toBe('2026-12-05T10:30:00.000Z');
  });

  it('ML-F1-F rejects missing required fields, oversize notes, null bytes, and invalid time zone', () => {
    expect(() =>
      validateCreateCallInput({ ...validInput, contactLabel: '   ' }, 'Asia/Kolkata'),
    ).toThrow();
    expect(() => validateCreateCallInput({ ...validInput, notes: '' }, 'Asia/Kolkata')).toThrow();
    expect(() =>
      validateCreateCallInput({ ...validInput, notes: 'x'.repeat(10_001) }, 'Asia/Kolkata'),
    ).toThrow();
    expect(() =>
      validateCreateCallInput({ ...validInput, notes: 'bad\u0000byte' }, 'Asia/Kolkata'),
    ).toThrow();
    expect(() =>
      validateCreateCallInput({ ...validInput, timeZone: 'Invalid/Zone_Name' }, 'Asia/Kolkata'),
    ).toThrow();
  });

  it('ML-F1-F rejects recording, audio, or transcription fields via strict allow-list schema', () => {
    expect(() =>
      validateCreateCallInput(
        { ...validInput, audioUrl: 'https://example.test/call.mp3' },
        'Asia/Kolkata',
      ),
    ).toThrow();
    expect(() =>
      validateUpdateCallInput(
        { ...validInput, version: 1, transcript: 'not allowed' },
        'Asia/Kolkata',
      ),
    ).toThrow();
  });
});
