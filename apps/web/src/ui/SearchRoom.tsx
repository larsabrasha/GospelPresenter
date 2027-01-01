/**
 * The room round a search field drawn lower than 44 px where a press lands in it all the same (issue 84): a label of the
 * field's with no words, over its icon's place and a little past its box (`className`, how far). It lies behind the field,
 * in a box that is `relative isolate`, so a press on the words still puts the caret where it is. The field's name is its
 * own `aria-label`.
 */
export function SearchRoom({ htmlFor, className }: { htmlFor: string; className: string }) {
  return <label htmlFor={htmlFor} className={`absolute -z-10 inset-x-0 cursor-text ${className}`} />;
}
