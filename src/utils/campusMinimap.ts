/**
 * Shared 2D campus minimap renderer used by both desktop SandboxHUD and mobile MobileHUD.
 */
export function drawCampusMinimap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  playerPosition: { x: number; y: number; z: number },
  playerRotationY: number
): void {
  const mapExtent = 210;
  const worldToMapX = (wx: number) => ((wx + mapExtent) / (mapExtent * 2)) * w;
  const worldToMapY = (wz: number) => ((wz + mapExtent) / (mapExtent * 2)) * h;
  const isCompact = w < 150;

  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, w, h);

  // 1. Campus Grounds Base
  const minX = worldToMapX(-200);
  const maxX = worldToMapX(200);
  const minY = worldToMapY(-200);
  const maxY = worldToMapY(200);
  ctx.fillStyle = '#142918';
  ctx.fillRect(minX, minY, maxX - minX, maxY - minY);

  // 2. Racha Kalwa Rain Water Canal
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(
    worldToMapX(148),
    worldToMapY(-140),
    worldToMapX(156) - worldToMapX(148),
    worldToMapY(115) - worldToMapY(-140)
  );
  ctx.fillRect(
    worldToMapX(-160),
    worldToMapY(111),
    worldToMapX(156) - worldToMapX(-160),
    worldToMapY(119) - worldToMapY(111)
  );

  // 3. 60-Bus Bay
  ctx.fillStyle = '#d2b79b';
  ctx.fillRect(
    worldToMapX(34),
    worldToMapY(-171),
    worldToMapX(150) - worldToMapX(34),
    worldToMapY(-115) - worldToMapY(-171)
  );
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 1;
  ctx.strokeRect(
    worldToMapX(34),
    worldToMapY(-171),
    worldToMapX(150) - worldToMapX(34),
    worldToMapY(-115) - worldToMapY(-171)
  );

  ctx.fillStyle = '#ca8a04';
  const hudCols = [50.25, 62.75, 86.25, 98.75, 122.25, 134.75];
  const hudSlots = [-168.0, -164.2, -160.4, -156.6, -152.8, -149.0, -129.0, -125.6, -122.2, -118.8];
  const busW = isCompact ? 3 : 6;
  const busH = isCompact ? 2 : 3;
  hudCols.forEach((cx) => {
    hudSlots.forEach((sz) => {
      ctx.fillRect(worldToMapX(cx - 5.25), worldToMapY(sz - 1.25), busW, busH);
    });
  });

  // 4. CVR Park
  ctx.fillStyle = '#15803d';
  ctx.fillRect(
    worldToMapX(34),
    worldToMapY(-104),
    worldToMapX(125) - worldToMapX(34),
    worldToMapY(-40) - worldToMapY(-104)
  );
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 1;
  ctx.strokeRect(
    worldToMapX(34),
    worldToMapY(-104),
    worldToMapX(125) - worldToMapX(34),
    worldToMapY(-40) - worldToMapY(-104)
  );
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(worldToMapX(142), worldToMapY(-162), isCompact ? 2 : 3, 0, Math.PI * 2);
  ctx.fill();

  // 5. Road Network
  ctx.fillStyle = '#334155';
  ctx.fillRect(minX, worldToMapY(-193), maxX - minX, worldToMapY(-179) - worldToMapY(-193));
  ctx.fillRect(
    worldToMapX(18.8),
    worldToMapY(-172),
    worldToMapX(31.2) - worldToMapX(18.8),
    worldToMapY(-115) - worldToMapY(-172)
  );
  ctx.fillRect(
    worldToMapX(28.5),
    worldToMapY(-144),
    worldToMapX(46) - worldToMapX(28.5),
    worldToMapY(-132) - worldToMapY(-144)
  );
  ctx.fillRect(
    worldToMapX(31.2),
    worldToMapY(-115),
    worldToMapX(150) - worldToMapX(31.2),
    worldToMapY(-105) - worldToMapY(-115)
  );

  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.arc(worldToMapX(25), worldToMapY(-110), isCompact ? 3.5 : 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.arc(worldToMapX(25), worldToMapY(-110), isCompact ? 1.5 : 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#334155';
  ctx.fillRect(
    worldToMapX(-85),
    worldToMapY(-114.5),
    worldToMapX(18.8) - worldToMapX(-85),
    worldToMapY(-105.5) - worldToMapY(-114.5)
  );
  ctx.fillStyle = '#f472b6';
  ctx.fillRect(
    worldToMapX(6.8),
    worldToMapY(-172),
    worldToMapX(9.2) - worldToMapX(6.8),
    worldToMapY(-110) - worldToMapY(-172)
  );
  ctx.fillStyle = '#475569';
  ctx.fillRect(
    worldToMapX(-7.5),
    worldToMapY(-172),
    worldToMapX(0.0) - worldToMapX(-7.5),
    worldToMapY(-110) - worldToMapY(-172)
  );
  ctx.fillStyle = '#334155';
  ctx.fillRect(
    worldToMapX(18.8),
    worldToMapY(-105),
    worldToMapX(31.2) - worldToMapX(18.8),
    worldToMapY(-40) - worldToMapY(-105)
  );
  ctx.fillRect(
    worldToMapX(18.8),
    worldToMapY(-40),
    worldToMapX(31.2) - worldToMapX(18.8),
    worldToMapY(115) - worldToMapY(-40)
  );

  // CSE Pedestrian Plaza
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(
    worldToMapX(31.2),
    worldToMapY(-37.75),
    worldToMapX(118.0) - worldToMapX(31.2),
    worldToMapY(-26.25) - worldToMapY(-37.75)
  );
  ctx.fillStyle = '#334155';

  ctx.fillRect(
    worldToMapX(-86),
    worldToMapY(-134.5),
    worldToMapX(140) - worldToMapX(-86),
    worldToMapY(-125.5) - worldToMapY(-134.5)
  );
  ctx.fillRect(
    worldToMapX(-95.8),
    worldToMapY(-130),
    worldToMapX(-88.2) - worldToMapX(-95.8),
    worldToMapY(-38) - worldToMapY(-130)
  );
  ctx.fillRect(
    worldToMapX(-109.8),
    worldToMapY(-38),
    worldToMapX(-102.2) - worldToMapX(-109.8),
    worldToMapY(78) - worldToMapY(-38)
  );
  ctx.fillRect(
    worldToMapX(-44),
    worldToMapY(-130),
    worldToMapX(-32) - worldToMapX(-44),
    worldToMapY(-38) - worldToMapY(-130)
  );
  ctx.fillRect(
    worldToMapX(-58),
    worldToMapY(-38),
    worldToMapX(-46) - worldToMapX(-58),
    worldToMapY(115) - worldToMapY(-38)
  );
  ctx.fillRect(
    worldToMapX(-86),
    worldToMapY(-50.8),
    worldToMapX(31) - worldToMapX(-86),
    worldToMapY(-43.2) - worldToMapY(-50.8)
  );
  ctx.fillRect(
    worldToMapX(-86),
    worldToMapY(14.2),
    worldToMapX(140) - worldToMapX(-86),
    worldToMapY(21.8) - worldToMapY(14.2)
  );
  ctx.fillRect(
    worldToMapX(137),
    worldToMapY(-130),
    worldToMapX(143) - worldToMapX(137),
    worldToMapY(105) - worldToMapY(-130)
  );
  ctx.fillRect(
    worldToMapX(-86),
    worldToMapY(102),
    worldToMapX(140) - worldToMapX(-86),
    worldToMapY(108) - worldToMapY(102)
  );

  // 6. Cricket Stadium Oval
  const cOvalX = worldToMapX(82);
  const cOvalY = worldToMapY(78);
  const cRadiusX = (42 / (mapExtent * 2)) * w;
  const cRadiusY = (32 / (mapExtent * 2)) * h;
  ctx.beginPath();
  ctx.ellipse(cOvalX, cOvalY, cRadiusX, cRadiusY, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#22c55e';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#d97706';
  ctx.fillRect(cOvalX - 4, cOvalY - 2, 8, 4);

  // 7. Sports Courts
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(worldToMapX(-16), worldToMapY(29), worldToMapX(12) - worldToMapX(-16), worldToMapY(43) - worldToMapY(29));
  ctx.fillStyle = '#eab308';
  ctx.fillRect(worldToMapX(-8), worldToMapY(60), worldToMapX(12) - worldToMapX(-8), worldToMapY(76) - worldToMapY(60));

  // 8. Building Footprints
  const buildings = [
    { name: 'GATE', x: 25, z: -172, w: 22, d: 6, color: '#f59e0b' },
    { name: 'MAIN', x: -12, z: -75, w: 44, d: 56, color: '#38bdf8' },
    { name: 'PORTICO', x: 14, z: -75, w: 8, d: 20, color: '#0284c7' },
    { name: 'PG', x: -65, z: -75, w: 42, d: 56, color: '#94a3b8' },
    { name: 'LIB', x: -23.4, z: -23, w: 40.8, d: 21.4, color: '#cbd5e1' },
    { name: 'FY', x: -79, z: -10, w: 42, d: 46, color: '#94a3b8' },
    { name: 'SSB', x: -8, z: 7, w: 36, d: 20, color: '#a78bfa' },
    { name: 'CSE', x: 76, z: -15, w: 84, d: 18, color: '#60a5fa' },
    { name: 'WS1', x: 82, z: 10, w: 60, d: 14, color: '#f87171' },
    { name: 'WS2', x: 64, z: 34, w: 56, d: 14, color: '#f87171' },
    { name: 'WS3', x: 118, z: 34, w: 48, d: 16, color: '#f87171' },
    { name: 'EXAM', x: -24, z: 68, w: 26, d: 16, color: '#94a3b8' },
    { name: 'XFMR', x: -70, z: 48, w: 14, d: 12, color: '#eab308' },
    { name: 'STP', x: -127, z: -5, w: 12, d: 12, color: '#06b6d4' },
    { name: 'HOSTEL', x: -155, z: 115, w: 45, d: 30, color: '#94a3b8' },
    { name: 'STORE', x: -132, z: 78, w: 20, d: 14, color: '#64748b' },
  ];

  buildings.forEach((b) => {
    const bx = worldToMapX(b.x - b.w / 2);
    const by = worldToMapY(b.z - b.d / 2);
    const bw = worldToMapX(b.x + b.w / 2) - bx;
    const bh = worldToMapY(b.z + b.d / 2) - by;

    ctx.fillStyle = b.color;
    ctx.fillRect(bx, by, Math.max(bw, 2), Math.max(bh, 2));
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(bx, by, Math.max(bw, 2), Math.max(bh, 2));

    if (w >= 180 && b.name !== 'PORTICO') {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 7px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.name, bx + bw / 2, by + bh / 2);
    }
  });

  // 9. Perimeter Compound Wall
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);

  // 10. Live Player Position & Rotating Directional Arrow
  const px = worldToMapX(playerPosition.x);
  const py = worldToMapY(playerPosition.z);

  ctx.beginPath();
  ctx.arc(px, py, isCompact ? 4.5 : 6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(px, py, isCompact ? 2.5 : 3.5, 0, Math.PI * 2);
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = isCompact ? 1 : 1.5;
  ctx.stroke();

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-playerRotationY - Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(0, isCompact ? -6 : -8);
  ctx.lineTo(isCompact ? 2.5 : 3.5, 2);
  ctx.lineTo(isCompact ? -2.5 : -3.5, 2);
  ctx.closePath();
  ctx.fillStyle = '#38bdf8';
  ctx.fill();
  ctx.restore();

  // 11. North Indicator
  ctx.fillStyle = '#38bdf8';
  ctx.font = isCompact ? 'bold 8px monospace' : 'bold 9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('▲ N', 6, isCompact ? 11 : 13);
}
