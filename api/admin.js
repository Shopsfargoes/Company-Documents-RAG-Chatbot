// ONE Vercel function for every /api/admin/* address.
//
// Vercel's free (Hobby) plan allows 12 functions per deployment, and every file
// in api/ becomes one. So the admin handlers live in lib/admin/ and this file
// routes to them. The web addresses are unchanged: vercel.json rewrites
// /api/admin/<name> to /api/admin?action=<name>. As a fallback the action is
// also read from the end of the path, in case the original URL is passed on.
import { json } from '../lib/http.js';
import aiTest from '../lib/admin/ai-test.js';
import documents from '../lib/admin/documents.js';
import drive from '../lib/admin/drive.js';
import embed from '../lib/admin/embed.js';
import preview from '../lib/admin/preview.js';
import settings from '../lib/admin/settings.js';
import sync from '../lib/admin/sync.js';
import users from '../lib/admin/users.js';

const ROUTES = {
  'ai-test': aiTest,
  documents,
  drive,
  embed,
  preview,
  settings,
  sync,
  users,
};

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const action = url.searchParams.get('action') ?? url.pathname.split('/').filter(Boolean).pop();
    const handler = Object.hasOwn(ROUTES, action) ? ROUTES[action] : null;
    if (!handler) return json({ error: 'Not found' }, 404);
    return handler.fetch(request);
  },
};