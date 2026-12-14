import * as THREE from 'three';

export function addCarLabel(car, name, color, title) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  const extra=title?64:0;
  canvas.height = 144+extra;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#26372eee';
  ctx.beginPath();
  ctx.roundRect(8, 8, 496, 112+extra, 48);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(240, 116+extra);
  ctx.lineTo(272, 116+extra);
  ctx.lineTo(256, 140+extra);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(66, 64, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fafbf3';
  ctx.font = '600 78px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 280, 66, 370);
  if(title){
    ctx.fillStyle='#ccff78';
    ctx.font='bold 39px Arial';
    ctx.fillText(title,256,144,460);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  label.name = `Owner label: ${name}`;
  label.scale.set(2.2, 2.2 * canvas.height / canvas.width, 1);
  label.position.y = new THREE.Box3().setFromObject(car.group).max.y + .5;
  car.group.add(label);
  car.label = label;
}
