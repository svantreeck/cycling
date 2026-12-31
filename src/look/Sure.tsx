/** Something that can't be undone: it asks first, in the place where you wanted it. */
export function Sure({ children: question, yes, no = 'Keep it', onYes, onNo }: { children: string; yes: string; no?: string; onYes(): void; onNo(): void }) {
  return (
    <div className="sure" role="alertdialog" aria-label={question}>
      <p>{question}</p>
      <button className="press danger" onClick={onYes}>
        {yes}
      </button>
      {/* so that Enter alone can't do any harm */}
      <button className="press" autoFocus onClick={onNo}>
        {no}
      </button>
    </div>
  );
}
