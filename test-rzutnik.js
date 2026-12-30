const assert=require('assert');
const C=require('./app/assets/core.js');
// homografia: kwadrat -> trapez, narozniki i srodek
const dst=[{x:100,y:50},{x:900,y:120},{x:820,y:700},{x:180,y:760}];
const H=C.homography(C.unitSquare(),dst);
assert(H,'homografia null');
C.unitSquare().forEach((p,i)=>{const q=C.applyH(H,p.x,p.y);
  assert(Math.abs(q.x-dst[i].x)<1e-6&&Math.abs(q.y-dst[i].y)<1e-6,'naroznik '+i);});
const mid=C.applyH(H,0.5,0.5);
assert(mid.x>400&&mid.x<600&&mid.y>350&&mid.y<500,'srodek '+JSON.stringify(mid));
// odwrotna: trapez -> kwadrat
const H2=C.homography(dst,C.unitSquare());
const back=C.applyH(H2,mid.x,mid.y);
assert(Math.abs(back.x-0.5)<1e-6&&Math.abs(back.y-0.5)<1e-6,'odwrotna');
// strefy
const r=C.makeZone('prostokat',{cx:.5,cy:.5,w:.6,h:.4});
assert.strictEqual(r.points.length,4);
assert(C.pointInPolygon({x:.5,y:.5},r.points));
assert(!C.pointInPolygon({x:.05,y:.05},r.points));
assert(Math.abs(C.polygonArea(r.points)-0.24)<1e-9);
assert.strictEqual(C.makeZone('trojkat').points.length,3);
assert.strictEqual(C.makeZone('wielokat').points.length,5);
assert.strictEqual(C.makeZone('kolo').points.length,16);
assert(C.addPoint(r,0)&&r.points.length===5&&r.kind==='wielokat');
assert(C.removePoint(r,1)&&r.points.length===4);
const tri=C.makeZone('trojkat');assert(!C.removePoint(tri,0),'min 3 punkty');
C.moveZone(r,0.1,-0.05);
assert(Math.abs(r.points[0].x-0.3)<1e-9);
// projekt round-trip, kilka stref, ustawienia
const zones=[r,C.makeZone('wielokat',{effect:'ogien',text:'Test'})];
zones[1].content='napis';
const json=C.serializeProject('Sciana salon',zones,{brightness:0.8,rotation:90});
const p=C.parseProject(json);
assert.strictEqual(p.name,'Sciana salon');assert.strictEqual(p.zones.length,2);
assert.strictEqual(p.settings.rotation,90);
assert.strictEqual(p.zones[1].effect,'ogien');
assert.throws(()=>C.parseProject('{"app":"inna","zones":[]}'));
assert.throws(()=>C.parseProject('{"app":"rzutnik-mad3d","zones":[{"points":[{x:0,y:0}]}]}'));
// bbox
const b=C.bbox([{x:.2,y:.3},{x:.8,y:.1},{x:.5,y:.9}]);
assert.deepStrictEqual(b,{x0:.2,y0:.1,x1:.8,y1:.9});
console.log('OK: homografia, strefy, punkty, projekt round-trip, bbox');
console.log('srodek trapezu:',mid);
