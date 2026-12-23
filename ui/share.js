// Turns a race or a week into a picture and hands it to the phone's own share
// menu. Where there is none (most computers), the picture is downloaded instead.
// It is drawn on this device; nothing is sent anywhere until the player picks an app.

import {sceneStill, SCENE_W, SCENE_H} from './runner/scene.js';

const WIDTH = 1080, HEIGHT = 1350, EDGE = 64;   // a portrait picture that fits chats and feeds
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/**
 * picture = {
 *   name          file name without .png
 *   look, stage   the runner to show
 *   label, big    small line, and the headline under it
 *   facts         up to three [name, value] pairs
 *   days          optional: seven monthGrid() days for a row of dots
 * }
 */
function draw(picture) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const g = canvas.getContext('2d');
  // The colours of the theme the player uses.
  const style = getComputedStyle(document.documentElement);
  const color = name => style.getPropertyValue(name).trim();
  const write = (text, x, y, size, weight, fill, align = 'left', room = WIDTH - 2 * EDGE) => {
    g.font = `${weight} ${size}px ${FONT}`;
    g.fillStyle = fill;
    g.textAlign = align;
    g.fillText(text, x, y, room); // squeezed when it would be wider than the room
  };

  g.fillStyle = color('--bg'); // the page colour: light in the white themes
  g.fillRect(0, 0, WIDTH, HEIGHT);

  // The runner on the track, enlarged without blurring the pixels.
  const top = 150, sceneWidth = WIDTH - 2 * EDGE, sceneHeight = Math.round(sceneWidth * SCENE_H / SCENE_W);
  write('In Track', EDGE, 104, 48, 800, color('--text'));
  g.save();
  g.beginPath();
  if (g.roundRect) g.roundRect(EDGE, top, sceneWidth, sceneHeight, 36);
  else g.rect(EDGE, top, sceneWidth, sceneHeight);
  g.clip();
  const scene = sceneStill(picture.look, picture.stage);
  g.imageSmoothingEnabled = scene.width > SCENE_W;      // a finer scene (detailed shoes) barely grows, so smooth it
  g.drawImage(scene, EDGE, top, sceneWidth, sceneHeight);
  g.restore();

  // Without the row of days there is room for a larger headline.
  const bigSize = picture.days ? 112 : 200;
  let y = top + sceneHeight + (picture.days ? 92 : 110);
  write(picture.label, EDGE, y, 42, 600, color('--accent-ink'));
  y += bigSize;
  write(picture.big, EDGE, y, bigSize, 900, color('--text'));

  if (picture.days) {
    y += 90;
    const step = sceneWidth / 7, radius = 34;
    picture.days.forEach((day, i) => {
      const x = EDGE + step * i + step / 2;
      g.beginPath();
      g.arc(x, y, radius, 0, 2 * Math.PI);
      g.fillStyle = day.full ? color('--main') : color('--card');
      g.fill();
      g.lineWidth = 6;
      g.strokeStyle = day.done ? color('--main') : color('--track');
      g.stroke();
      if (day.full) {
        g.beginPath();
        g.moveTo(x - 14, y + 1);
        g.lineTo(x - 4, y + 12);
        g.lineTo(x + 15, y - 11);
        g.lineWidth = 8;
        g.lineCap = g.lineJoin = 'round';
        g.strokeStyle = '#fff';
        g.stroke();
      }
      write('MTWTFSS'[i], x, y + 82, 32, 700, color('--muted'), 'center');
    });
  }

  const column = sceneWidth / picture.facts.length;
  picture.facts.forEach(([name, value], i) => {
    write(name, EDGE + column * i, HEIGHT - 138, 34, 600, color('--muted'), 'left', column - 24);
    write(value, EDGE + column * i, HEIGHT - 76, 56, 800, color('--text'), 'left', column - 24);
  });
  return canvas;
}

export async function sharePicture(picture, api) {
  const blob = await new Promise(done => draw(picture).toBlob(done, 'image/png'));
  if (!blob) return api.toast('The picture could not be made on this device');
  const file = new File([blob], picture.name + '.png', {type: 'image/png'});
  if (navigator.canShare?.({files: [file]})) {
    try {
      return await navigator.share({files: [file]});
    } catch (error) {
      if (error?.name === 'AbortError') return undefined; // closed the share menu: fine
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return api.toast('Picture saved to your downloads');
}
