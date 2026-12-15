import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const baseProducts = [
  { name: 'Arabika Gayo Aceh', origin: 'Aceh Tengah', category: 'Single Origin', basePrice: 85000, roast: 'Medium', notes: 'Rempah, cokelat hitam, caramel' },
  { name: 'Arabika Kintamani Bali', origin: 'Bangli, Bali', category: 'Single Origin', basePrice: 88000, roast: 'Light-Medium', notes: 'Jeruk manis, floral, madu' },
  { name: 'Arabika Toraja Sapan', origin: 'Tana Toraja', category: 'Single Origin', basePrice: 92000, roast: 'Medium', notes: 'Herbal, kacang panggang, brown sugar' },
  { name: 'Arabika Flores Bajawa', origin: 'Ngada, NTT', category: 'Single Origin', basePrice: 89000, roast: 'Medium', notes: 'Cokelat susu, vanila, rempah hangat' },
  { name: 'Arabika Ciwidey Honey', origin: 'Bandung Selatan', category: 'Honey Process', basePrice: 95000, roast: 'Light-Medium', notes: 'Madu hutan, apel merah, teh hitam' },
  { name: 'Arabika Ijen Raung', origin: 'Bondowoso, Jatim', category: 'Washed Process', basePrice: 84000, roast: 'Medium', notes: 'Gula aren, lemon, bersih' },
  { name: 'Robusta Temanggung', origin: 'Temanggung, Jateng', category: 'Fine Robusta', basePrice: 62000, roast: 'Medium-Dark', notes: 'Dark chocolate, tembakau manis, tebal' },
  { name: 'Robusta Lampung Barat', origin: 'Liwa, Lampung', category: 'Fine Robusta', basePrice: 58000, roast: 'Dark', notes: 'Karamel gelap, hazelnut, body kuat' },
  { name: 'House Blend Espresso', origin: 'Nusantara Blend', category: 'Espresso Blend', basePrice: 75000, roast: 'Medium-Dark', notes: 'Krim tebal, kakao, manis seimbang' },
  { name: 'Nusantara Cold Brew', origin: 'Blend Jawa-Sumatra', category: 'Ready to Brew', basePrice: 78000, roast: 'Medium', notes: 'Smooth, cokelat dingin, low acidity' },
  { name: 'Papua Wamena Classic', origin: 'Jayawijaya, Papua', category: 'Single Origin', basePrice: 98000, roast: 'Medium', notes: 'Floral lembut, gula tebu, silky' },
  { name: 'Kerinci Natural Berry', origin: 'Kerinci, Jambi', category: 'Natural Process', basePrice: 94000, roast: 'Light-Medium', notes: 'Beri merah, mangga, winey' },
];

const editions = [
  'Reserve', 'Classic', 'Select', 'Signature', 'Estate', 'Micro Lot',
  'Roaster Choice', 'Artisan', 'Heritage', 'Seasonal', 'Fresh Crop', 'Limited',
];
const grinds = ['Biji Utuh', 'Giling Kasar', 'Giling Medium', 'Giling Halus'];
const weights = ['250g', '500g', '1kg'];

const products = [];
for (let i = 1; i <= 1000; i++) {
  const baseIdx = (i - 1) % 12;
  const imgNum = String(baseIdx + 1).padStart(2, '0');
  const base = baseProducts[baseIdx];
  const cycle = Math.floor((i - 1) / 12);
  const edition = editions[cycle % editions.length];
  const grind = grinds[(i - 1) % grinds.length];
  const weight = weights[(i - 1) % weights.length];
  const weightMult = weight === '1kg' ? 3.5 : weight === '500g' ? 1.9 : 1;
  const price = Math.round((base.basePrice * weightMult + (cycle % 5) * 2000) / 1000) * 1000;

  products.push({
    id: i,
    sku: `KN-${String(i).padStart(4, '0')}`,
    name: i <= 12 ? base.name : `${base.name} ${edition} #${i}`,
    origin: base.origin,
    category: base.category,
    roast: base.roast,
    notes: base.notes,
    weight,
    grind,
    price,
    image: `assets/product-${imgNum}.webp`,
  });
}

const outDir = path.join(ROOT_DIR, 'data');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'products.json');
fs.writeFileSync(outPath, JSON.stringify(products), 'utf8');

const sizeKB = (fs.statSync(outPath).size / 1024).toFixed(2);
const gayoCount = products.filter((p) =>
  `${p.name} ${p.origin} ${p.category} ${p.notes}`.toLowerCase().includes('arabika gayo')
).length;

console.log(`Generated ${products.length} products -> ${outPath} (${sizeKB} KB)`);
console.log(`Matches for 'arabika gayo': ${gayoCount}`);
console.log('Categories:', [...new Set(products.map((p) => p.category))].join(', '));
