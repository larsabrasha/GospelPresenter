import { describe, expect, it } from 'vitest';
import { clientErrorReportSchema } from '@gp/core';
import { reportOf } from '../src/clientErrors.ts';

describe('reportOf', () => {
  it('says what kind of error it was and where in the code, never its text, nor which presentation', () => {
    const error = Object.assign(new TypeError("Cannot read properties of undefined (reading 'Markörvers')"), { stack: 'TypeError: …\n    at Songs (https://app.example.org/assets/index-A1.js:12:34)' });

    const report = reportOf(error, '/presentations/P1', 'f88d45a');

    expect(report).toEqual({ message: 'TypeError: null-property', stack: 'index-A1.js:12:34', where: '/presentations/*', version: 'f88d45a' });
  });

  it('does not say what was thrown when it is no error', () => {
    expect(reportOf('Markörvers', '/', null)).toEqual({ message: 'Error: other', stack: null, where: '/', version: null });
  });

  it('carries the numbers it is given, but one that is none, so the server takes it', () => {
    const report = reportOf(new Error('x'), '/', null, { mb: 12, seconds: Number.NaN });

    expect(clientErrorReportSchema.parse(report).numbers).toEqual({ mb: 12 });
  });
});
