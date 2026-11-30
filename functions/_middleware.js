// Il binding R2 su Cloudflare si chiama "Gallery": il codice usa GALLERY.
// Qui si accettano entrambi i nomi, così non serve rinominare nulla nel pannello.
export async function onRequest(context) {
  const env = context.env;
  if (!env.GALLERY) env.GALLERY = env.Gallery || env.gallery;
  return context.next();
}
