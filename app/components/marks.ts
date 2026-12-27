// The logo images printed on the bottles. Every model loads its images through here, so a page can
// hold its first frame until they are all drawn, and none of them pops in late.

const images = new Map<string, Promise<HTMLImageElement>>();
const pending = new Set<Promise<unknown>>();

export const loadMark = (src: string): Promise<HTMLImageElement> => {
  let image = images.get(src);
  if (!image) {
    image = new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => { images.delete(src); fail(new Error(`could not load ${src}`)); };
      i.src = src;
    });
    images.set(src, image);
  }
  const settled = image.then(() => {}, () => {}).then(() => { pending.delete(settled); });
  pending.add(settled);
  return image;
};

// Resolves once every image asked for so far has loaded (or failed) and been drawn, or after `limit`
// ms, so a slow connection still gets the bottles
export const marksReady = async (limit = 4000) => {
  const settle = async () => {
    while (pending.size) {
      await Promise.all(pending);
      await new Promise((r) => setTimeout(r)); // let the models draw what has just arrived
    }
  };
  await Promise.race([settle(), new Promise((r) => setTimeout(r, limit))]);
};
