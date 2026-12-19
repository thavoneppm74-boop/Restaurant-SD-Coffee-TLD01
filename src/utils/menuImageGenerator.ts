/**
 * Generates an appetizing vector-painted JPEG thumbnail (< 90 KB) for voice-created menu items
 * so created dishes look great on POS, Menu Board TV, and Online Store without exceeding Firestore 120KB limit.
 */
export function generateMenuItemImage(
  name: string,
  station: 'kitchen' | 'bar' | 'dessert' = 'kitchen',
): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const lower = name.toLowerCase();
  const isCoffee =
    station === 'bar' ||
    /coffee|latte|espresso|cappuccino|mocha|americano|ກາເຟ|ລາເຕ້|ເອສເປຣສໂຊ|ຊາ|matcha|ມັດຊະ|ນ້ຳປັ່ນ|juice|tea/.test(
      lower,
    );
  const isNoodle = /ເຝີ|ເຂົ້າປຽກ|ໝີ່|pho|noodle|ramen|pasta|ເສັ້ນ/.test(lower);
  const isDessert =
    station === 'dessert' || /cake|croissant|bakery|dessert|ice|ຂະໜົມ|ເຄັກ|ຂອງຫວານ|ບິງຊູ/.test(lower);

  const grad = ctx.createLinearGradient(0, 0, 320, 320);
  if (isCoffee) {
    grad.addColorStop(0, '#4A2C1D');
    grad.addColorStop(1, '#1F110A');
  } else if (isDessert) {
    grad.addColorStop(0, '#BE185D');
    grad.addColorStop(1, '#831843');
  } else if (isNoodle) {
    grad.addColorStop(0, '#B45309');
    grad.addColorStop(1, '#78350F');
  } else {
    grad.addColorStop(0, '#14532D');
    grad.addColorStop(1, '#052E16');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 320, 320);

  // Soft studio highlight circle
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  ctx.arc(160, 145, 108, 0, Math.PI * 2);
  ctx.fill();

  // Plate / Cup silhouette
  ctx.fillStyle = '#FFFBEB';
  ctx.beginPath();
  ctx.arc(160, 145, 82, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = isCoffee ? '#6F4E37' : isDessert ? '#F472B6' : isNoodle ? '#F59E0B' : '#EA580C';
  ctx.beginPath();
  ctx.arc(160, 145, 64, 0, Math.PI * 2);
  ctx.fill();

  // Accent garnish / foam
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.arc(146, 132, 16, 0, Math.PI * 2);
  ctx.fill();

  // Dish badge label at bottom
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(0, 248, 320, 72);

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px sans-serif';
  const cleanTitle = name.trim().slice(0, 22) || 'Menu Item';
  ctx.fillText(cleanTitle, 160, 286);

  ctx.fillStyle = '#FDE68A';
  ctx.font = '600 12px sans-serif';
  ctx.fillText('Restaurant and SD Coffee TLD', 160, 306);

  let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
  if (dataUrl.length > 95000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.6);
  }
  return dataUrl;
}
