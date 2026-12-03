(() => {
  'use strict';
  const paths = {
    settings:'M3 8 C3 5 4 4 6 4 M21 8 C21 5 20 4 18 4 M2 11 Q6 9 10 11 L10 15 Q9 19 5 18 Q2 18 2 14 Z M14 11 Q18 9 22 11 L22 14 Q22 18 18 18 Q14 18 14 15 Z M10 12 Q12 10 14 12',
    upload:'M3 9 L3 5 Q3 4 5 4 H10 L12 7 H19 Q21 7 21 9 V11 M2.5 11 H22 L19 20 H3 Z',
    lock:'M5 10 H19 V21 H5 Z M8 10 V7 A4 4 0 0 1 16 7 V10 M12 14 V17',
    tree:'M10 3 H14 V7 H10 Z M12 7 V12 M4 16 V12 H20 V16 M2 16 H6 V20 H2 Z M10 16 H14 V20 H10 Z M18 16 H22 V20 H18 Z M12 12 V16',
    globe:'M22 12 A10 10 0 1 1 2 12 A10 10 0 1 1 22 12 M2 12 H22 M4 6 Q12 10 20 6 M4 18 Q12 14 20 18 M12 2 C6 6 6 18 12 22 C18 18 18 6 12 2',
    person:'M3 3 H19 Q21 3 21 5 V21 H3 Z M7 7 A2 2 0 1 0 11 7 A2 2 0 1 0 7 7 M5.5 14 Q6 10 9 10 Q12 10 12.5 14 Z M15 7 H18 M15 10 H18 M6 17 H18',
    people:'M8 4 A3.4 3.4 0 1 1 7.99 4 M2 20 Q2 12 8 12 Q14 12 14 20 M16 5 A3 3 0 0 1 16 11 M16 13 Q21 13 22 20',
    pin:'M12 22 C9 18 4 13 4 9 A8 8 0 1 1 20 9 C20 13 15 18 12 22 Z M14.5 9 A2.5 2.5 0 1 1 9.5 9 A2.5 2.5 0 1 1 14.5 9',
    close:'M5 5 L19 19 M19 5 L5 19',
    anchor:'M12 2 V5 M12 19 V22 M2 12 H5 M19 12 H22 M20 12 A8 8 0 1 1 4 12 A8 8 0 1 1 20 12 M14 12 A2 2 0 1 1 10 12 A2 2 0 1 1 14 12',
    panel:'M3 4 H21 V20 H3 Z M9 4 V20 M16 8 L13 12 L16 16',
    fullscreen:'M3 9 V3 H9 M15 3 H21 V9 M21 15 V21 H15 M9 21 H3 V15',
    fit:'M3 8 V4 H7 M17 4 H21 V8 M21 16 V20 H17 M7 20 H3 V16 M8 8 H16 V16 H8 Z',
    search:'M16 9 A7 7 0 1 1 2 9 A7 7 0 1 1 16 9 M14 15 L21 22',
    left:'M14 5 L7 12 L14 19', right:'M10 5 L17 12 L10 19', down:'M5 8.5 L12 15.5 L19 8.5',
    pan:'M12 3 V21 M3 12 H21 M9 6 L12 3 L15 6 M9 18 L12 21 L15 18 M6 9 L3 12 L6 15 M18 9 L21 12 L18 15',
    plus:'M4 12 H20 M12 4 V20', minus:'M4 12 H20', home:'M3 11 L12 3 L21 11 M5 10 V21 H19 V10',
    link:'M14 4 H20 V10 M20 4 L11 13 M10 5 H5 Q4 5 4 7 V19 H17 Q19 19 19 17 V14',
    file:'M5 2 H14 L19 7 V22 H5 Z M14 2 V7 H19 M8 12 H16 M8 16 H16',
    book:'M2 4 Q7 2 12 6 Q17 2 22 4 V19 Q17 17 12 21 Q7 17 2 19 Z M12 6 V21'
  };

  function icons(parent=document) {
    for (const el of parent.querySelectorAll('canvas[data-icon]')) {
      const name=el.dataset.icon;
      el.width=80;el.height=80;const c=el.getContext('2d');c.scale(80/24,80/24);
      const color=getComputedStyle(el).color;
      if (!paths[name]) continue;
      c.strokeStyle=color;c.lineWidth=el.classList.contains('tile-icon')?1:1.55;c.lineCap='round';c.lineJoin='round';
      if (el.classList.contains('tile-icon')) {c.translate(3,3);c.scale(.75,.75);}
      c.stroke(new Path2D(paths[name]));
    }
  }

  function grain() {
    const el=document.createElement('canvas');el.width=el.height=120;const c=el.getContext('2d');
    const im=c.createImageData(120,120);let state=311;
    for(let n=0;n<im.data.length;n+=4){state=(state*16807)%2147483647;im.data[n]=80;im.data[n+1]=65;im.data[n+2]=36;im.data[n+3]=state%7;}
    c.putImageData(im,0,0);document.documentElement.style.setProperty('--grain','url('+el.toDataURL()+')');
  }
  window.AtlasDraw={icons,grain};
})();
