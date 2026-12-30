const q = new URLSearchParams(location.search);
// Every visual pass is reversible: turn one off here, or per visit with ?pass01=0
export const PASS = { terrain: q.get('pass01') !== '0', material: q.get('pass02') !== '0', light: q.get('pass02') !== '0' && q.get('pass03') !== '0', air: q.get('pass04') !== '0' }; // moving light needs the reflective materials
// ?grey=1 flat silhouette, ?grey=2 neutral clay (review views; no post-processing)
export const GREY = +(q.get('grey') || 0);
export const QUERY = q;
