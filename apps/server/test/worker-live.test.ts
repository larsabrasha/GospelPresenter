// The code a Durable Object answers a closing live socket with (worker-live.ts): never one `close` throws on.
import { describe, expect, it } from 'vitest';
import { answerCode } from '../src/worker-live.ts';

describe('answerCode', () => {
  it('answers a socket gone without a closing frame (1006) with a normal close', () => {
    // Arrange
    const gone = 1006;

    // Act
    const answer = answerCode(gone);

    // Assert
    expect(answer).toBe(1000);
  });

  it('answers the other codes no endpoint may send (1005, 1015) with a normal close', () => {
    // Arrange
    const reserved = [1005, 1015];

    // Act
    const answers = reserved.map(answerCode);

    // Assert
    expect(answers).toEqual([1000, 1000]);
  });

  it('answers a code the client sent with that same code', () => {
    // Arrange
    const sent = [1000, 1001, 4001];

    // Act
    const answers = sent.map(answerCode);

    // Assert
    expect(answers).toEqual(sent);
  });
});
