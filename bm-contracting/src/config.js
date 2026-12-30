const q = new URLSearchParams(location.search);
// Every visual pass is reversible: turn one off here, or per visit with ?pass01=0
export const PASS = { terrain: q.get('pass01') !== '0', material: q.get('pass02') !== '0', light: q.get('pass02') !== '0' && q.get('pass03') !== '0', air: q.get('pass04') !== '0', mist: q.get('pass05') !== '0' && q.get('mist') !== 'off', blur: q.get('pass06') !== '0' && q.get('blur') !== '0', grade: q.get('pass06') !== '0' && q.get('grade') !== '0' }; // moving light needs the reflective materials
// ?grey=1 flat silhouette, ?grey=2 neutral clay (review views; no post-processing)
export const GREY = +(q.get('grey') || 0);
export const QUERY = q;
// ?mist=full or ?mist=light fixes the quality of the cloud and mist; by default phones get light, and slow machines step down by themselves
export const MIST = ['full', 'light'].includes(q.get('mist')) ? q.get('mist') : null;
// ?stage=raw shows the lit scene with no tone curve, ?stage=tone adds the tone curve, ?stage=grade (default) adds the finish
export const STAGE = ['raw', 'tone'].includes(q.get('stage')) ? q.get('stage') : 'grade';
