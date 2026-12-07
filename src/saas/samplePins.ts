// Sample neighbour listings for the demo map. NOT real properties: fixed points on houses in the
// Rosebank / Saxonwold area (picked from the satellite tile) with made-up prices. Always labelled SAMPLE in the UI.
export type PinStatus = 'for_sale' | 'under_offer' | 'sold';
export const STATUS: Record<PinStatus, { label: string; color: string; soft: string; text: string }> = {
  for_sale: { label: 'FOR SALE', color: '#22A745', soft: '#E4F3E8', text: '#1E7B3A' },
  under_offer: { label: 'UNDER OFFER', color: '#F5961E', soft: '#FDEFD9', text: '#A8610A' },
  sold: { label: 'SOLD', color: '#E0352B', soft: '#FBE4E2', text: '#B3261E' },
};
export const asStatus = (s: unknown): PinStatus => (s === 'under_offer' || s === 'sold' ? s : 'for_sale');

export interface PinListing { slug: string; title: string; suburb: string; city: string; price: string; beds: number; baths: number; size: number; lat: number; lng: number; status: PinStatus; coverUrl?: string | null; whatsapp?: string; sample?: boolean; current?: boolean; id?: string }

// z18 tile origin (151491, 150817), 256 px tiles
const px = (x: number, y: number) => {
  const n = 2 ** 18; const gx = 151491 + x / 256; const gy = 150817 + y / 256;
  return { lng: (gx / n) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * gy) / n))) * 180) / Math.PI };
};
export const POINT = { apartment: { lat: -26.1591084, lng: 28.0436 }, townhouse: px(282, 300), penthouse: px(510, 385) };
const PH = ['416c9babfd0959c24a6403b8', '48abba1e51e7b16ce16b7465'];
const S = (i: number, x: number, y: number, title: string, price: string, beds: number, baths: number, size: number, status: PinStatus): PinListing => ({ slug: 'sample-' + i, title, suburb: i % 2 ? 'Rosebank' : 'Saxonwold', city: 'Johannesburg', price, beds, baths, size, ...px(x, y), status, coverUrl: `/api/public/photo?id=${PH[i % 2]}`, sample: true });
export const SAMPLE_PINS: PinListing[] = [
  S(1, 247, 432, '24 Oak Avenue', 'R 4 250 000', 4, 3, 320, 'for_sale'),
  S(2, 300, 428, '8 Jacaranda Road', 'R 3 890 000', 4, 3, 290, 'under_offer'),
  S(3, 187, 430, '15 Rivonia Close', 'R 5 100 000', 5, 4, 410, 'sold'),
  S(4, 180, 325, '3 Kloof Lane', 'R 2 950 000', 3, 2, 240, 'for_sale'),
  S(5, 228, 295, '41 Sherborne Road', 'R 3 400 000', 3, 2, 260, 'for_sale'),
  S(6, 405, 520, '12 Bompas Street', 'R 4 600 000', 4, 3, 350, 'for_sale'),
  S(7, 460, 595, '9 Cedar Way', 'R 3 150 000', 3, 2, 230, 'sold'),
  S(8, 520, 518, '27 Tyrwhitt Avenue', 'R 3 720 000', 4, 2, 280, 'under_offer'),
  S(9, 580, 500, '6 Garden Close', 'R 2 800 000', 3, 2, 210, 'for_sale'),
  S(10, 385, 265, '19 Elm Street', 'R 3 300 000', 3, 2, 250, 'for_sale'),
  S(11, 435, 255, '2 Protea Road', 'R 4 050 000', 4, 3, 300, 'sold'),
  S(12, 680, 355, '33 Weston Road', 'R 3 600 000', 4, 2, 270, 'for_sale'),
  S(13, 655, 483, '5 Acacia Drive', 'R 2 650 000', 3, 2, 220, 'under_offer'),
  S(14, 255, 630, '14 Fricker Road', 'R 4 900 000', 5, 4, 380, 'for_sale'),
  S(15, 140, 540, '7 Lily Lane', 'R 3 050 000', 3, 2, 235, 'sold'),
  S(16, 655, 610, '21 Maple Street', 'R 3 450 000', 4, 3, 265, 'for_sale'),
];
