// Fotos: se achican antes de subir (lectura más rápida y liviana) y se guardan como asset.
const MAX_SIDE = 1600;

export async function shrinkImage(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && blob.size < 1.5e6) return blob;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise((r) => canvas.toBlob((b) => r(b ?? blob), 'image/jpeg', 0.85));
  } catch {
    return blob; // formato que el navegador no sabe abrir: se sube tal cual
  }
}

export async function uploadPhoto(assets, blob) {
  if (!assets) return null;
  try {
    const small = await shrinkImage(blob);
    const res = await assets.upload(small);
    return res?.url ?? (res?.id ? `/_blob/${res.id}` : null);
  } catch {
    return null;
  }
}

export async function loadImage(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('imagen no disponible');
  return res.blob();
}
