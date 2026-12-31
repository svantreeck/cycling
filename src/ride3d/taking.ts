/** Dev only: how a page that takes pictures ahead of time hands them to build/pictures.mjs, which saves them. */
const send = (name: string, body: Blob | string) => fetch(`/taken/${name}`, { method: 'POST', body });

export const sendPicture = async (name: string, picture: OffscreenCanvas, quality: number) => send(`${name}.webp`, await picture.convertToBlob({ type: 'image/webp', quality }));
/** What there is to know about them, as this repository keeps its files. */
export const sendNote = (name: string, note: unknown) => send(`${name}.json`, `${JSON.stringify(note, null, 2)}\n`);

/** Take them all, and say when that's done, or why it can't be. */
export async function taking(take: () => Promise<void>) {
  try {
    await take();
    await send('done', '');
  } catch (e) {
    await send('failed', String((e as Error).stack ?? e));
  }
}
