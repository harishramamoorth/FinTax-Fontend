export function getImgSrc(img: any): string {
  if (!img) return '';
  if (typeof img === 'string') return img;
  return img.src || '';
}

