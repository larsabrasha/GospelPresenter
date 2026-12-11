// A printout's pages (docs/printing.md, "Pages"): blocks are never cut, a heading stays with what follows it, and the
// last page never holds one point alone.
import { describe, expect, it } from 'vitest';
import { fewest, paginate } from '../src/pages/print/paginate.ts';

describe('fewest', () => {
  it('keeps the normal layout while it fits one page', () => {
    // Arrange
    const normal = [[1, 2]];

    // Act
    const chosen = fewest(normal, [[1, 2]]);

    // Assert
    expect(chosen).toEqual({ pages: normal, tight: false });
  });

  it('takes the tight layout when it saves a page', () => {
    // Arrange
    const tight = [[1, 2, 3]];

    // Act
    const chosen = fewest([[1, 2], [3]], tight);

    // Assert
    expect(chosen).toEqual({ pages: tight, tight: true });
  });

  it('keeps the normal layout of many pages when there is no tight one', () => {
    // Arrange
    const normal = [[1], [2]];

    // Act
    const chosen = fewest(normal);

    // Assert
    expect(chosen).toEqual({ pages: normal, tight: false });
  });
});

describe('paginate', () => {
  it('keeps every block on one page while they fit', () => {
    // Arrange
    const blocks = [{ height: 100 }, { height: 100 }, { height: 100 }];

    // Act
    const pages = paginate(blocks, 300);

    // Assert
    expect(pages).toEqual([[0, 1, 2]]);
  });

  it('starts a new page with the block that does not fit', () => {
    // Arrange
    const blocks = [{ height: 200 }, { height: 200 }, { height: 200 }];

    // Act
    const pages = paginate(blocks, 450);

    // Assert
    expect(pages).toEqual([[0, 1], [2]]);
  });

  it('moves a heading to the next page with the block it keeps with', () => {
    // Arrange
    const blocks = [{ height: 300 }, { height: 40, keep: true }, { height: 200 }];

    // Act
    const pages = paginate(blocks, 400);

    // Assert
    expect(pages).toEqual([[0], [1, 2]]);
  });

  it('gives a block taller than a page a page of its own', () => {
    // Arrange
    const blocks = [{ height: 100 }, { height: 900 }, { height: 100 }];

    // Act
    const pages = paginate(blocks, 500);

    // Assert
    expect(pages).toEqual([[0], [1], [2]]);
  });

  it('takes a second point over when one point alone would end the printout', () => {
    // Arrange
    const blocks = [{ height: 100 }, ...Array.from({ length: 4 }, () => ({ height: 100, point: true }))];

    // Act
    const pages = paginate(blocks, 400);

    // Assert
    expect(pages).toEqual([[0, 1, 2], [3, 4]]);
  });

  it('leaves a lone last block that is not a point where it is', () => {
    // Arrange
    const blocks = [{ height: 100, point: true }, { height: 100, point: true }, { height: 100, point: true }, { height: 100 }];

    // Act
    const pages = paginate(blocks, 300);

    // Assert
    expect(pages).toEqual([[0, 1, 2], [3]]);
  });
});
