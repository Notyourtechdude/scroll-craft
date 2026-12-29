// All copy lives here. Facts (names, services, address, coverage, phone, hours, social links)
// come from the company profile supplied by the client. No project counts, years or guarantees
// are stated, because none were supplied.

export const SITE = {
  name: 'Al Sanad Althahabi',
  descriptor: 'Building Maintenance',
  legal: ['Al Sanad Al Thahabai Building Maintenance L.L.C', 'Alsanad Althahabi Building Maintenance L.L.C S.O.C (Dubai)'],
  phone: '06 704 9013',
  tel: 'tel:+97167049013',
  office: ['Black Square, Al Rashidiya 1', 'Ajman, United Arab Emirates'],
  hours: ['Monday to Saturday', '8:00 AM – 4:00 PM'],
  instagram: 'https://www.instagram.com/alsanad_althahabi/',
  linkedin: 'https://www.linkedin.com/posts/alsanad-al-thahabi-building-maintenance_alsanadalthahabi-buildingmaintenance-uae-activity-7454802346619891712-E7AW',
};

// Drawn south-west to north-east as evenly spaced lights: a schematic, not a map.
export const EMIRATES = [
  { name: 'Abu Dhabi' }, { name: 'Dubai' }, { name: 'Sharjah' }, { name: 'Ajman', office: true }, { name: 'Umm Al Quwain' }, { name: 'Ras Al Khaimah' },
];

// Counts of things modelled in the scene (used by the read-out, not business figures).
export const COLUMNS = 15;
export const CRACKS = 12;

// start/end are scroll progress (0..1). The 3D world is keyed to the same numbers.
export const CHAPTERS = [
  {
    id: 'arrival', label: 'Arrival', start: 0, end: .1, side: 'left',
    kicker: 'Building maintenance across the UAE',
    title: ['Every building', 'gets tired.'],
    body: 'Al Sanad Althahabi strengthens, seals, waterproofs and repaints them. Scroll to bring this one back.',
  },
  {
    id: 'signs', label: 'The signs', start: .1, end: .225, side: 'left',
    kicker: 'The signs',
    title: ['Cracks are', 'a message.'],
    body: 'Hairlines, loose concrete, damp where it should be dry. Heat, humidity and time leave marks on every building. The sooner they are read, the smaller the job.',
  },
  {
    id: 'strengthening', label: 'Strengthening', start: .225, end: .405, side: 'right',
    kicker: 'Structural strengthening',
    title: ['Put the strength', 'back in.'],
    body: 'Work starts where the load is: around the columns, under the beams, along the slab.',
    list: ['Column and slab jacketing', 'Beam strengthening', 'Steel reinforcement installation', 'Carbon fiber reinforcement systems'],
  },
  {
    id: 'repair', label: 'Crack repair', start: .405, end: .545, side: 'left',
    kicker: 'Concrete and crack repair',
    title: ['Sealed from', 'the inside.'],
    body: 'Dry and wet cracks are filled with specialized injection methods. Then the damaged concrete around them is made good.',
    list: ['Dry crack injection', 'Wet crack injection', 'Concrete rehabilitation'],
  },
  {
    id: 'waterproofing', label: 'Waterproofing', start: .545, end: .71, side: 'right',
    kicker: 'Waterproofing and insulation',
    title: ['Now let', 'it rain.'],
    body: 'Insulation against the heat, then a waterproof layer over the top of it.',
    list: ['Membrane waterproofing', 'Cementitious waterproofing', 'Thermal insulation'],
  },
  {
    id: 'finish', label: 'Painting and tiles', start: .71, end: .84, side: 'left',
    kicker: 'General building maintenance',
    title: ['Then make it', 'look new.'],
    body: 'The part everyone sees, on villas and buildings, inside and out.',
    list: ['Interior and exterior villa painting', 'Tile replacement', 'Surface rehabilitation'],
  },
  {
    id: 'coverage', label: 'Coverage', start: .84, end: .925, side: 'top',
    kicker: 'Where we work',
    title: ['Six emirates.'],
    body: 'Based in Ajman, working from Abu Dhabi to Ras Al Khaimah.',
  },
  {
    id: 'contact', label: 'Contact', start: .925, end: 1, side: 'left', hold: true, contact: true,
    kicker: 'Contact',
    title: ['Tell us what', 'needs fixing.'],
    body: '',
  },
];
