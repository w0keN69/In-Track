// Pixel trails use only small rectangles. The fitting room's grow factor
// changes the reach and spread without distorting the individual shapes.
import {COLLECTION_COLOURS} from './collectionArt.js';

const {sin, floor, round} = Math;
const fish = ['.....65.665..','...566556665.','.56655556605.','...555556665.','.....7755....'];
const paw = ['..55.55..','..55.55..','..33.33..','55..5..55','55.545.55','3.54445.3','..44444..','.4442444.','.22...22.'];
const flake = ['.....5.....','....545....','..5..4..5..','...5.4.5...','.5..535..5.','54443534445','.5..535..5.','...5.4.5...','..5..4..5..','....545....','.....5.....'];
const chips = [['xxx','.x.'],['.xx','xx.'],['xx','xx'],['x..','xxx'],['xxxx']];
const suits = [['..0..','.000.','00000','0.0.0','..0..','.000.'],['..6..','.666.','66666','.686.','..6..']];
const ids = ['koistream', 'pixelburst', 'pawprints', 'snowdrift', 'cardshuffle'];

export function drawCollectionTrail(g, id, x, y, t, grow) {
  const index = ids.indexOf(id);
  if (index === -1) return;
  const colours = COLLECTION_COLOURS[index], alpha = g.globalAlpha ?? 1;
  function dot(k, dx, dy, w = 1, h = 1) {
    g.fillStyle = colours[k];
    g.fillRect(round(x + dx), round(y + dy), w, h);
  }
  function glyph(rows, dx, dy) {
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
      if (rows[r][c] !== '.') dot(rows[r][c], dx+c, dy+r);
    }
  }
  function particles(count, speed, draw) {
    for (let j = 0; j < count; j++) {
      const u = (t*speed + j/count)%1;
      g.globalAlpha = alpha*Math.min(1, u*10, (1-u)*5);
      draw(-u*68*grow, u, j);
    }
  }
  if (id === 'koistream') {
    for (let n = 0; n < 70; n++) {
      const h = sin(n/12-t*5)*(6+n*.06)*grow;
      dot(2,-n*grow,h,2,3);
      dot((n+floor(t*24))%12 < 3 ? 5 : 4,-n*grow,h-1,2);
    }
    particles(3,.63,(a,u,j) => {
      const b = (-6+sin(u*10-t*5)*10)*grow;
      const flap = round(2*sin(u*12.56+j));
      dot(3,a-8,b+flap-2,2,5);
      dot(4,a-6,b+flap/2-1,3,3);
      glyph(fish,a-6,b-2);
      dot(0,a+4,b);
    });
  } else if (id === 'pixelburst') {
    particles(24,1.22,(a,u,j) => dot([6,7,4][j%3],a,((j*17)%35-17)*grow,1+j%11,1+j%2));
    particles(6,.91,(a,u,j) => {
      const shape = chips[j%5], d = 2+j%2, b = ((j*11)%25-12+3*sin(u*6))*grow;
      for (let r = 0; r < shape.length; r++) for (let c = 0; c < shape[r].length; c++) {
        if (shape[r][c] !== 'x') continue;
        dot(1,a+c*d-4,b+r*d-2,d+1,d+1);
        dot([4,6,7,3,4][j%5],a+c*d-4,b+r*d-2,d,d);
        dot(5,a+c*d-4,b+r*d-2);
      }
    });
  } else if (id === 'pawprints') {
    particles(18,.84,(a,u,j) => {
      g.globalAlpha *= .65*(1-u);
      dot(j%2 ? 3 : 4,a,(21-((j*17)%18)*u)*grow,2+j%5,1+j%3);
    });
    particles(4,.85,(a,u,j) => glyph(paw,a-4,(10-18*u+(j%2 ? 7 : -7))*grow-4));
  } else if (id === 'snowdrift') {
    particles(27,1.4,(a,u,j) => {
      g.globalAlpha *= 1-u;
      dot(j%2 ? 4 : 5,a,(15*sin(3*u+j)+6*u)*grow,j%3 ? 2 : 9,j%3 ? 2 : 1);
    });
    particles(5,.75,(a,u,j) => glyph(flake,a-5,(sin(u*6+j*3)*12-4+u*6)*grow-5));
  } else {
    particles(20,1.15,(a,u,j) => {
      const b = ((j*13)%26-12-7*sin(3*u))*grow;
      dot(j%2 ? 4 : 3,a,b,2,2);
      if (j%3 === 0) { dot(7,a-1,b,4); dot(5,a,b-1,1,4); }
    });
    particles(4,.61,(a,u,j) => {
      const b = (6-19*sin(u*Math.PI)+(j%2 ? 6 : -5))*grow;
      for (let h = -5; h <= 5; h++) {
        const pos = round(h*sin(u*8+j*5)*.45);
        dot(0,a+pos-4,b+h,9);
        if (Math.abs(h) < 5) dot(5,a+pos-3,b+h,7);
      }
      glyph(suits[j%2],a-2,b-2);
    });
  }
  g.globalAlpha = alpha;
}
