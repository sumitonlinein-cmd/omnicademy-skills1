// Run with: npm test   (needs Node 18 or newer; no packages to install)
import test from 'node:test';
import assert from 'node:assert/strict';
import { ok, clip, emailOk, slug, ytId, csvCell, toCsv, cleanQs, splitCourse, joinCourse, shuffle } from '../assets/js/lib.js';

test('links must be https', () => {
  assert.equal(ok('https://example.com'), true);
  assert.equal(ok('http://example.com'), false);
  assert.equal(ok('javascript:alert(1)'), false);
  assert.equal(ok(''), false);
});

test('clip, email and slug', () => {
  assert.equal(clip('  hello  ', 3), 'hel');
  assert.equal(clip(null, 5), '');
  assert.equal(emailOk('a@b.co'), true);
  assert.equal(emailOk('a@b'), false);
  assert.equal(slug('Video Editing! 101'), 'video-editing-101');
});

test('YouTube links', () => {
  const id = 'dQw4w9WgXcQ';
  assert.equal(ytId('https://youtu.be/' + id), id);
  assert.equal(ytId('https://www.youtube.com/watch?v=' + id + '&t=5'), id);
  assert.equal(ytId('https://youtube.com/shorts/' + id), id);
  assert.equal(ytId('https://example.com/v'), '');
});

test('CSV cells are quoted and formulas are neutralised', () => {
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell('=SUM(A1)'), `"'=SUM(A1)"`);
  assert.equal(csvCell('+1'), `"'+1"`);
  assert.equal(toCsv([['a', 'b'], ['c', '@d']]), '"a","b"\r\n"c","\'@d"');
});

test('questions need text, two answers and a right answer', () => {
  const r = cleanQs([
    { q: 'Good?', opts: ['yes', '', 'no'], a: 2 },
    { q: 'No right answer', opts: ['a', 'b'], a: -1 },
    { q: '', opts: ['', ''], a: 0 },
    { q: 'One option', opts: ['a', ''], a: 0 },
  ]);
  assert.deepEqual(r.qs, [{ q: 'Good?', opts: ['yes', 'no'] }]);
  assert.deepEqual(r.keys, [1]);
  assert.equal(r.skip, 2);
});

test('the public part of a course never contains answers', () => {
  const f = {
    title: 'Video editing', desc: 'd', tags: ['a', ''], status: 'open', batch: '', learn: ['x'], published: true, order: 1,
    lv: [
      { title: 'Shoot', task: 't', desc: 'long', tool: 'Phone', time: '15 min', steps: ['one', ' '], video: 'https://youtu.be/dQw4w9WgXcQ', mcq: [{ q: 'Q?', opts: ['x', 'y'], a: 1 }] },
      { title: 'Cuts', task: '', desc: '', tool: '', time: '', steps: [], video: 'http://bad', mcq: [] },
      { title: '', mcq: [] },
    ],
    fq: [{ q: 'Final?', opts: ['p', 'q', 'r'], a: 0 }],
  };
  const r = splitCourse(f);
  assert.equal(r.course.levels.length, 2);
  assert.equal(r.course.finalCount, 1);
  assert.equal(r.skip, 1);
  assert.deepEqual(r.keys.answerSets, { L0: [1], F: [0] });
  const publicText = JSON.stringify([r.course, r.lessons]);
  assert.ok(!/"a":/.test(publicText), 'no answer index in public data');
  assert.equal(r.lessons.levels[1].video, '', 'non-https video links are dropped');
  assert.deepEqual(r.lessons.levels[0].steps, ['one']);
});

test('a course can be split and joined again without losing anything', () => {
  const f = {
    title: 'T', desc: 'D', tags: ['a'], status: 'soon', batch: 'Jan', learn: ['l'], published: false, order: 3,
    lv: [{ title: 'L1', task: 'g', desc: 'd', tool: 't', time: '5 min', steps: ['s'], video: '', mcq: [{ q: 'Q', opts: ['a', 'b', 'c'], a: 2 }] }],
    fq: [{ q: 'F', opts: ['a', 'b'], a: 1 }],
  };
  const r = splitCourse(f);
  const back = joinCourse(r.course, r.lessons, r.keys);
  assert.deepEqual(back.lv, f.lv);
  assert.deepEqual(back.fq, f.fq);
  assert.equal(back.title, 'T'); assert.equal(back.status, 'soon'); assert.equal(back.order, 3);
});

test('shuffle keeps every item', () => {
  const a = [1, 2, 3, 4, 5, 6];
  assert.deepEqual(shuffle(a).sort(), a);
});
