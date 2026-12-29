const q = new URLSearchParams(location.search);
// Every visual pass is reversible: turn one off here, or per visit with ?pass01=0
export const PASS = { terrain: q.get('pass01') !== '0', material: q.get('pass02') !== '0' };
// ?grey=1 flat silhouette, ?grey=2 neutral clay (review views; no post-processing)
export const GREY = +(q.get('grey') || 0);
export const QUERY = q;
