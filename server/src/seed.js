// Seeds the pilot with sample units, categories, demo accounts and SYNTHETIC complaints.
// Run with: npm run seed   (add --reset to wipe existing data first)
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { db } from './db.js';
import { flagPossibleDuplicates } from './lib/intelligence.js';

if (process.argv.includes('--reset')) {
  db.exec(`DELETE FROM audit_log; DELETE FROM notifications; DELETE FROM duplicate_flags; DELETE FROM status_history;
           DELETE FROM attachments; DELETE FROM complaints; DELETE FROM users; DELETE FROM categories; DELETE FROM units;`);
}
if (db.prepare('SELECT COUNT(*) n FROM users').get().n > 0) {
  console.log('Database already has data. Run "npm run seed -- --reset" to start over.');
  process.exit(0);
}

const units = [
  ['Water & Sanitation Unit (pilot)', 'Water supply, burst pipes, sewer blockages'],
  ['Electricity Unit (pilot)', 'Power outages, faulty lines, streetlights'],
  ['Roads & Drainage Unit (pilot)', 'Potholes, damaged roads, blocked drains'],
  ['Waste Management Unit (pilot)', 'Refuse collection, illegal dumping'],
  ['Public Facilities Unit (pilot)', 'Markets, clinics, schools, public toilets'],
];
const unitId = {};
for (const [name, description] of units) unitId[name.split(' ')[0]] = db.prepare('INSERT INTO units (name, description) VALUES (?, ?)').run(name, description).lastInsertRowid;

const categories = [
  ['water', 'Water supply', 'water,tap,pipe,burst,leak,leaking,sewer,sewage,borehole,no water,dry taps,low pressure,dirty water', unitId.Water],
  ['electricity', 'Electricity', 'electricity,power,outage,blackout,load shedding,transformer,cable,wire,streetlight,street light,electric,pole,sparking', unitId.Electricity],
  ['roads', 'Road infrastructure', 'road,pothole,potholes,tar,bridge,drainage,drain,culvert,flooding,flooded,traffic light,speed hump,gravel', unitId.Roads],
  ['waste', 'Waste collection', 'garbage,rubbish,refuse,waste,trash,dump,dumping,bin,collection,litter,smell,uncollected', unitId.Waste],
  ['facilities', 'Public facilities', 'market,clinic,hospital,school,toilet,ablution,park,library,building,shelter,bus stop,roof', unitId.Public],
  ['other', 'Other community services', '', unitId.Public],
];
const catId = {};
for (const [slug, name, keywords, unit] of categories) catId[slug] = db.prepare('INSERT INTO categories (slug, name, keywords, default_unit_id) VALUES (?, ?, ?, ?)').run(slug, name, keywords, unit).lastInsertRowid;

const DEMO_PASSWORD = 'Demo12345!';
const hash = bcrypt.hashSync(DEMO_PASSWORD, 12);
const addUser = db.prepare('INSERT INTO users (name, email, phone, password_hash, role, unit_id) VALUES (?, ?, ?, ?, ?, ?)');
const admin = addUser.run('System Administrator', 'admin@civicvoice.test', null, hash, 'admin', null).lastInsertRowid;
addUser.run('Pilot Analyst', 'analyst@civicvoice.test', null, hash, 'analyst', null);
const officers = {
  water: addUser.run('Mwila Banda', 'water.officer@civicvoice.test', null, hash, 'officer', unitId.Water).lastInsertRowid,
  electricity: addUser.run('Chanda Phiri', 'power.officer@civicvoice.test', null, hash, 'officer', unitId.Electricity).lastInsertRowid,
  roads: addUser.run('Bwalya Mulenga', 'roads.officer@civicvoice.test', null, hash, 'officer', unitId.Roads).lastInsertRowid,
  waste: addUser.run('Natasha Tembo', 'waste.officer@civicvoice.test', null, hash, 'officer', unitId.Waste).lastInsertRowid,
  facilities: addUser.run('Joseph Zulu', 'facilities.officer@civicvoice.test', null, hash, 'officer', unitId.Public).lastInsertRowid,
};
officers.other = officers.facilities;
const citizens = [
  addUser.run('Demo Citizen', 'citizen@civicvoice.test', '+260 97 0000001', hash, 'citizen', null).lastInsertRowid,
  addUser.run('Test Resident A', 'resident.a@civicvoice.test', null, hash, 'citizen', null).lastInsertRowid,
  addUser.run('Test Resident B', 'resident.b@civicvoice.test', null, hash, 'citizen', null).lastInsertRowid,
];

// Synthetic Lusaka pilot areas (approximate centre points).
const areas = {
  Kabulonga: [-15.4167, 28.3333], Matero: [-15.3800, 28.2500], Chilenje: [-15.4500, 28.3000],
  Kalingalinga: [-15.4100, 28.3200], Mtendere: [-15.4200, 28.3500], Kanyama: [-15.4300, 28.2300],
  Chelstone: [-15.3700, 28.3700], Woodlands: [-15.4300, 28.3100], Garden: [-15.3900, 28.2700], Northmead: [-15.4000, 28.3000],
};
const samples = [
  ['water', 'No water for three days', 'Taps have been dry for three days in our section. Many households are affected.', 'Matero'],
  ['water', 'Burst pipe flooding the street', 'A main pipe burst near the junction and water is flowing into the road.', 'Kanyama'],
  ['water', 'Dirty brown tap water', 'Water coming from the tap is brown and smells. Residents are worried about health.', 'Chilenje'],
  ['water', 'Sewer overflowing near houses', 'The sewer line is blocked and sewage is overflowing next to homes.', 'Kanyama'],
  ['electricity', 'Power outage on whole street', 'No electricity since yesterday evening. The transformer made a loud noise.', 'Chelstone'],
  ['electricity', 'Streetlights not working', 'All streetlights along the main road are off, making it unsafe at night.', 'Kabulonga'],
  ['electricity', 'Sparking cable on pole', 'A cable on the pole near the school is sparking when it rains.', 'Mtendere'],
  ['roads', 'Large pothole on main road', 'Deep pothole in the middle of the road causing cars to swerve dangerously.', 'Woodlands'],
  ['roads', 'Blocked drainage causing flooding', 'Drain is blocked with sand and the road floods every time it rains.', 'Kalingalinga'],
  ['roads', 'Potholes near the market', 'Several potholes have formed on the road leading to the market.', 'Matero'],
  ['waste', 'Garbage not collected for two weeks', 'Refuse has not been collected and bins are overflowing with a bad smell.', 'Garden'],
  ['waste', 'Illegal dumping site growing', 'People are dumping rubbish on an empty plot next to the clinic.', 'Mtendere'],
  ['waste', 'Uncollected refuse at the bus stop', 'Rubbish has piled up at the bus stop for over a week.', 'Kanyama'],
  ['facilities', 'Clinic roof leaking', 'The roof of the waiting area at the clinic leaks badly when it rains.', 'Chilenje'],
  ['facilities', 'Public toilets at market closed', 'The ablution block at the market has been locked for a month.', 'Matero'],
  ['other', 'Broken park bench and swings', 'Play equipment in the community park is broken and unsafe for children.', 'Northmead'],
];
const flow = ['submitted', 'under_review', 'assigned', 'in_progress', 'resolved', 'closed'];
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ref = (date) => `CV-${date.replace(/-/g, '').slice(0, 8)}-${[...crypto.randomBytes(6)].map((b) => alphabet[b % alphabet.length]).join('')}`;
const jitter = () => (Math.random() - 0.5) * 0.008; // ~±400 m

const insertComplaint = db.prepare(`
  INSERT INTO complaints (reference, reporter_id, title, description, category_id, suggested_category_id, category_confirmed,
    lat, lng, area_text, location_source, incident_at, status, unit_id, assigned_officer_id, created_at, updated_at, resolved_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'map', ?, ?, ?, ?, ?, ?, ?)`);
const insertHistory = db.prepare(`INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)`);
const sqlTime = (d) => d.toISOString().replace('T', ' ').slice(0, 19);

db.transaction(() => {
  let i = 0;
  for (let round = 0; round < 3; round++) {
    for (const [cat, title, desc, area] of samples) {
      i++;
      const daysAgo = Math.floor(Math.random() * 100);
      const created = new Date(Date.now() - daysAgo * 86400000 - Math.random() * 86400000);
      const stage = daysAgo < 3 ? Math.floor(Math.random() * 2) : Math.min(5, Math.floor(Math.random() * 6) + (daysAgo > 30 ? 2 : 0));
      const status = flow[Math.min(stage, 5)];
      const [lat, lng] = areas[area];
      const officer = stage >= 2 ? officers[cat] : null;
      let t = created;
      const times = [created];
      for (let s = 1; s <= stage; s++) { t = new Date(t.getTime() + (6 + Math.random() * 60) * 3600000); times.push(t); }
      const resolvedAt = stage >= 4 ? sqlTime(times[4]) : null;
      const id = insertComplaint.run(ref(sqlTime(created)), citizens[i % citizens.length], title, desc, catId[cat], catId[cat], stage >= 1 ? 1 : 0,
        lat + jitter(), lng + jitter(), area, sqlTime(created), status, db.prepare('SELECT default_unit_id u FROM categories WHERE id = ?').get(catId[cat]).u,
        officer, sqlTime(created), sqlTime(times[stage]), resolvedAt).lastInsertRowid;
      insertHistory.run(id, null, 'submitted', citizens[i % citizens.length], 'Report received.', sqlTime(created));
      for (let s = 1; s <= stage; s++) insertHistory.run(id, flow[s - 1], flow[s], officers[cat], s === 4 ? 'Work completed by the field team.' : null, sqlTime(times[s]));
    }
  }
})();

// Two fresh, near-identical reports so the possible-duplicate flag is visible in the demo.
for (const [h, who, title] of [[30, 1, 'Refuse piling up near Kanyama market'], [6, 2, 'Rubbish not collected by the market']]) {
  const created = sqlTime(new Date(Date.now() - h * 3600000));
  const [lat, lng] = areas.Kanyama;
  const id = insertComplaint.run(ref(created), citizens[who], title, 'Garbage has not been collected for over a week and is blocking the road to the market.',
    catId.waste, catId.waste, 0, lat + 0.001 * who, lng, 'Kanyama', null, 'submitted', unitId.Waste, null, created, created, null).lastInsertRowid;
  insertHistory.run(id, null, 'submitted', citizens[who], 'Report received.', created);
  flagPossibleDuplicates(db.prepare('SELECT * FROM complaints WHERE id = ?').get(id));
}

db.prepare(`INSERT INTO audit_log (actor_id, action, entity, details) VALUES (?, 'system.seeded', 'system', '{"note":"synthetic pilot data"}')`).run(admin);

console.log(`Seeded ${db.prepare('SELECT COUNT(*) n FROM complaints').get().n} synthetic complaints.\n`);
console.log('Demo accounts (password for all: ' + DEMO_PASSWORD + ')');
console.log('  admin@civicvoice.test           System administrator');
console.log('  analyst@civicvoice.test         Management / analyst');
console.log('  water.officer@civicvoice.test   Officer, Water & Sanitation Unit');
console.log('  roads.officer@civicvoice.test   Officer, Roads & Drainage Unit');
console.log('  citizen@civicvoice.test         Citizen');
