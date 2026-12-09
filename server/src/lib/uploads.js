// Protected evidence uploads (FR4, Section 10).
// - only whitelisted types, checked by both declared MIME type and file signature ("magic bytes")
// - random server-generated filenames; the user's filename is never used on disk
// - stored outside any static/public folder and served only through an access-checked route
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_DIR = path.resolve(__dirname, '..', '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const ALLOWED = {
  'image/jpeg': { ext: '.jpg', max: 5 * 1024 * 1024, kind: 'image' },
  'image/png': { ext: '.png', max: 5 * 1024 * 1024, kind: 'image' },
  'image/webp': { ext: '.webp', max: 5 * 1024 * 1024, kind: 'image' },
  'video/mp4': { ext: '.mp4', max: 25 * 1024 * 1024, kind: 'video' },
  'video/webm': { ext: '.webm', max: 25 * 1024 * 1024, kind: 'video' },
};
export const MAX_FILES = 4;

export const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + ALLOWED[file.mimetype].ext),
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: MAX_FILES, fields: 20 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED[file.mimetype]) {
      const err = new Error(`"${file.originalname}" is not an accepted file type. Use JPG, PNG, WEBP, MP4 or WEBM.`);
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  },
});

function signatureMatches(filePath, mime) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(16);
  fs.readSync(fd, buf, 0, 16, 0);
  fs.closeSync(fd);
  switch (mime) {
    case 'image/jpeg': return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/png': return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'image/webp': return buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
    case 'video/mp4': return buf.toString('ascii', 4, 8) === 'ftyp';
    case 'video/webm': return buf.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    default: return false;
  }
}

export function removeFiles(files = []) {
  for (const f of files) fs.rm(f.path, { force: true }, () => {});
}

/** Returns an error message for the first invalid file, or null when all are fine. */
export function verifyFiles(files = []) {
  for (const f of files) {
    const rule = ALLOWED[f.mimetype];
    if (f.size > rule.max) return `"${f.originalname}" is too large. ${rule.kind === 'image' ? 'Images' : 'Videos'} must be under ${rule.max / 1024 / 1024} MB.`;
    if (!signatureMatches(f.path, f.mimetype)) return `"${f.originalname}" does not appear to be a valid ${rule.kind} file.`;
  }
  return null;
}
