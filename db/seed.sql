-- ===========================================================================
--  Perch — demo seed data
--
--  All four accounts use the password:  perchdemo123
--  (PBKDF2-SHA256, 210k iterations — real hashes, generated with Node crypto.)
--
--    maya@perch.demo   user       "Maya Okafor"
--    tom@perch.demo    operator   "Tom Whitfield"   owns  Bloomsbury Coffee House,
--                                                   manages Ozone Coffee Roasters
--    priya@perch.demo  operator   "Priya Raman"     manages British Library Café
--    sam@perch.demo    admin      "Sam Adeyemi"
--
--  Timestamps are RELATIVE (datetime('now','-n minutes')) so the demo never
--  goes stale: there is always a fresh check-in and a 90-minute-old one to show
--  the decay behaviour.
--
--  ⚠ Venue names, addresses and coordinates are real places in Bloomsbury /
--    central London; the desk facts, prices and reviews are ILLUSTRATIVE DEMO
--    DATA and are not verified claims about those businesses. Do not present
--    them as fact in a public listing.
-- ===========================================================================

PRAGMA foreign_keys = ON;

-- ------------------------------------------------------------------ users --

INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES
 ('u_maya','maya@perch.demo','Maya Okafor',
  'pbkdf2$210000$LZsd5SUYudJc0dq24SQf1Q==$5hTvKAjUJ05nVOS1ZAizkXpjb8ncsCsDa7hfXPjDG0w=',
  'user', datetime('now','-40 days')),
 ('u_tom','tom@perch.demo','Tom Whitfield',
  'pbkdf2$210000$7Zjit1zwhkw9KSHH9c1MEA==$n2iYI10P10vx9gAEiG5Vdu1Ln5L1G8jGWn10d1u2mCE=',
  'operator', datetime('now','-38 days')),
 ('u_priya','priya@perch.demo','Priya Raman',
  'pbkdf2$210000$xCtR2cSgykjbMp3H+abZWw==$Pwz1uMemttWv8KaPF+a/p3gbrpQk5tYG9AmdpAf0RlY=',
  'operator', datetime('now','-30 days')),
 ('u_sam','sam@perch.demo','Sam Adeyemi',
  'pbkdf2$210000$EW+t3R7nygfaJzH4180pig==$pXCWqmNbPUGazOVBjKc+GCsiSehdB8Ho0EjX2a8p3C8=',
  'admin', datetime('now','-60 days'));

-- ----------------------------------------------------------------- venues --
-- geohash values were computed from the coordinates (7 chars).

INSERT INTO venues (
  id, slug, name, category, description, seat_tip,
  address_line1, city, postcode, lat, lng, geohash, website,
  price_note, buy_in_required, min_spend_gbp, total_seats, desk_seats,
  time_limit_minutes, wifi, power, quiet, welcome,
  step_free, accessible_toilet, opening_hours,
  status, verified, completeness, created_by, published_at
) VALUES

 ('v_bl','british-library-cafe','British Library Café','library',
  'Vast, calm, and built for long sessions. The café floor is sociable; the upper reading areas are silent.',
  'Go up one level — the mezzanine has sockets along the whole wall.',
  '96 Euston Road','London','NW1 2DB',51.5299,-0.1276,'5cnuhge','https://www.bl.uk',
  'Free entry. Café tables expect a purchase; reading areas are free.',0,NULL,320,180,
  NULL,5,5,5,5, 1,1,
  '{"mon":[["09:30","20:00"]],"tue":[["09:30","20:00"]],"wed":[["09:30","20:00"]],"thu":[["09:30","20:00"]],"fri":[["09:30","18:00"]],"sat":[["09:30","17:00"]],"sun":[]}',
  'published',1,1.0,'u_priya',datetime('now','-35 days')),

 ('v_wellcome','wellcome-collection-reading-room','Wellcome Collection Reading Room','museum',
  'A beautiful circular reading room with a mix of sofas and desks. Free, no purchase needed, and genuinely quiet.',
  'The outer ring desks have power; the central sofas do not.',
  '183 Euston Road','London','NW1 2BE',51.5258,-0.1339,'5cnug5x','https://wellcomecollection.org',
  'Free. No purchase expected.',0,NULL,120,60,
  NULL,4,4,5,5, 1,1,
  '{"mon":[],"tue":[["10:00","18:00"]],"wed":[["10:00","18:00"]],"thu":[["10:00","18:00"]],"fri":[["10:00","18:00"]],"sat":[["10:00","18:00"]],"sun":[["10:00","18:00"]]}',
  'published',1,0.95,'u_sam',datetime('now','-34 days')),

 ('v_bloomsbury','bloomsbury-coffee-house','Bloomsbury Coffee House','cafe',
  'Small, friendly independent café. Laptops welcome before noon and after 2pm; they ask you to give up big tables at lunch.',
  'Window bar has the most sockets and the least foot traffic.',
  '20 Tavistock Place','London','WC1H 9RE',51.5253,-0.1257,'5cnuh5t','https://example.com/bloomsbury',
  'Buy a drink — about £3.50 for a flat white.',1,3.50,28,12,
  120,4,3,4,4, 0,0,
  '{"mon":[["07:30","17:00"]],"tue":[["07:30","17:00"]],"wed":[["07:30","17:00"]],"thu":[["07:30","17:00"]],"fri":[["07:30","17:00"]],"sat":[["08:30","17:00"]],"sun":[["09:30","16:00"]]}',
  'published',1,1.0,'u_tom',datetime('now','-33 days')),

 ('v_waterstones','waterstones-gower-street','Waterstones Gower Street Café','cafe',
  'Bookshop café on the first floor. Quiet by default, tolerant of laptops, coffee is decent but not cheap.',
  'First floor, back corner. Avoid the tables by the stairs.',
  '82 Gower Street','London','WC1E 6EQ',51.5225,-0.1330,'5cnug5q','https://example.com/waterstones',
  'Buy a drink — £3.80 minimum for a table.',1,3.80,24,10,
  90,4,2,5,4, 0,0,
  '{"mon":[["09:00","19:00"]],"tue":[["09:00","19:00"]],"wed":[["09:00","19:00"]],"thu":[["09:00","20:00"]],"fri":[["09:00","20:00"]],"sat":[["09:00","19:00"]],"sun":[["11:00","17:00"]]}',
  'published',0,0.9,'u_sam',datetime('now','-30 days')),

 ('v_ucl','ucl-student-centre','UCL Student Centre','other',
  'Purpose-built study space with excellent WiFi. Access is restricted to UCL students and staff with a card.',
  'Floors 2 and 3 are the quiet ones.',
  '27-28 Gordon Square','London','WC1H 0AH',51.5245,-0.1320,'5cnug5w','https://www.ucl.ac.uk',
  'Free but UCL card required at the door.',1,NULL,500,400,
  NULL,5,5,4,3, 1,1,
  '{"mon":[["00:00","23:59"]],"tue":[["00:00","23:59"]],"wed":[["00:00","23:59"]],"thu":[["00:00","23:59"]],"fri":[["00:00","23:59"]],"sat":[["00:00","23:59"]],"sun":[["00:00","23:59"]]}',
  'published',1,0.85,'u_sam',datetime('now','-29 days')),

 ('v_building','the-building-centre','The Building Centre Café','other',
  'Architecture centre with a public café and a big, underused basement table area. Free to sit in the exhibition space.',
  'Basement level is usually empty after 3pm.',
  '26 Store Street','London','WC1E 7BT',51.5197,-0.1310,'5cnuh4b','https://www.buildingcentre.co.uk',
  'Free to use the exhibition areas. Café purchase optional.',0,NULL,60,25,
  NULL,4,3,4,4, 1,1,
  '{"mon":[["09:00","18:00"]],"tue":[["09:00","18:00"]],"wed":[["09:00","18:00"]],"thu":[["09:00","18:00"]],"fri":[["09:00","18:00"]],"sat":[["10:00","17:00"]],"sun":[]}',
  'published',0,0.8,'u_sam',datetime('now','-28 days')),

 ('v_bm','british-museum-great-court','British Museum Great Court','museum',
  'Spectacular, echoing atrium. Free to enter, plenty of seats, but it is loud and busy — good for a short stint, not deep work.',
  'The side benches near the reading room entrance are the quietest.',
  'Great Russell Street','London','WC1B 3DG',51.5194,-0.1270,'5cnuh45','https://www.britishmuseum.org',
  'Free entry. No purchase needed.',0,NULL,200,70,
  NULL,4,2,2,3, 1,1,
  '{"mon":[["10:00","17:00"]],"tue":[["10:00","17:00"]],"wed":[["10:00","17:00"]],"thu":[["10:00","17:00"]],"fri":[["10:00","20:30"]],"sat":[["10:00","17:00"]],"sun":[["10:00","17:00"]]}',
  'published',1,0.75,'u_sam',datetime('now','-27 days')),

 ('v_ozone','ozone-leonard-street','Ozone Coffee Roasters','cafe',
  'Big, bright, serious coffee. Tables are for eating at peak times and one member of staff will ask you to move at Friday lunch.',
  'Downstairs has a long communal table that is laptop-friendly off-peak.',
  '11 Leonard Street','London','EC2A 4AQ',51.5245,-0.0824,'5cnum5e','https://example.com/ozone',
  'Buy a coffee — £4.00 minimum for table service.',1,4.00,60,20,
  90,5,3,3,2, 1,1,
  '{"mon":[["07:00","17:00"]],"tue":[["07:00","17:00"]],"wed":[["07:00","17:00"]],"thu":[["07:00","17:00"]],"fri":[["07:00","22:00"]],"sat":[["08:30","22:00"]],"sun":[["08:30","17:00"]]}',
  'published',1,0.85,'u_tom',datetime('now','-20 days')),

 ('v_barbican','barbican-kitchen','Barbican Kitchen','cafe',
  'Brutalist arts centre with a big canteen-style space. Unfashionably quiet on weekday afternoons and completely free to sit in the foyer.',
  'Foyer level, not the restaurant — the restaurant asks you to leave after eating.',
  'Silk Street','London','EC2Y 8DS',51.5199,-0.0937,'5cnuhf5','https://www.barbican.org.uk',
  'Free to sit in the foyer.',0,NULL,150,50,
  NULL,4,3,4,4, 1,1,
  '{"mon":[["09:00","23:00"]],"tue":[["09:00","23:00"]],"wed":[["09:00","23:00"]],"thu":[["09:00","23:00"]],"fri":[["09:00","23:00"]],"sat":[["09:00","23:00"]],"sun":[["10:00","23:00"]]}',
  'published',1,0.7,'u_sam',datetime('now','-18 days')),

 ('v_pancras','st-pancras-hotel-lobby','St Pancras Renaissance Hotel Lobby','hotel_lobby',
  'Grand Victorian lobby with deep sofas and a bar. Nobody checks whether you are a guest, but you are expected to order something.',
  'Seats by the fireplace, away from the piano.',
  'Euston Road','London','NW1 2AR',51.5300,-0.1250,'5cnuhgt','https://example.com/pancras',
  'Buy a drink from the bar — about £6.',1,6.00,40,15,
  NULL,4,3,4,3, 1,1,
  '{"mon":[["00:00","23:59"]],"tue":[["00:00","23:59"]],"wed":[["00:00","23:59"]],"thu":[["00:00","23:59"]],"fri":[["00:00","23:59"]],"sat":[["00:00","23:59"]],"sun":[["00:00","23:59"]]}',
  'published',0,0.6,'u_sam',datetime('now','-14 days')),

 -- Deliberately PENDING so the admin queue has something to approve in the demo
 ('v_hotel','bloomsbury-hotel-lounge','The Bloomsbury Hotel Lounge','hotel_lobby',
  'Quiet lounge area with deep chairs. Submitted by the hotel manager, awaiting ownership check.',
  'Second floor lounge, to the left of reception.',
  '16-22 Great Russell Street','London','WC1B 3NN',51.5188,-0.1252,'5cnuh4r','https://example.com/bloomsbury-hotel',
  'House guests free; visitors expected to buy from the lounge menu.',1,5.00,30,10,
  NULL,4,3,5,3, 1,1,'{}',
  'pending',0,0.55,'u_tom',NULL);

-- --------------------------------------------------------- venue members ---

INSERT INTO venue_members (venue_id, user_id, role, granted_at, granted_by) VALUES
 ('v_bloomsbury','u_tom','owner',  datetime('now','-33 days'),'u_sam'),
 ('v_ozone',     'u_tom','manager',datetime('now','-19 days'),'u_sam'),
 ('v_bl',        'u_priya','manager',datetime('now','-30 days'),'u_sam');

-- A pending ownership claim, so the admin queue has one to approve in the demo.
INSERT INTO claims (id, venue_id, user_id, evidence, status, created_at) VALUES
 ('c1','v_pancras','u_tom','I manage the lounge bar and can keep the hours up to date.','pending',datetime('now','-5 hours'));

-- ---------------------------------------------------- availability reports --
-- Mix of ages so the demo shows: fresh + high confidence, medium, and decayed.

INSERT INTO availability_reports (id, venue_id, user_id, state, note, source, created_at) VALUES
 ('a1','v_bl','u_maya','seats_free','Mezzanine is half empty','user',datetime('now','-6 minutes')),
 ('a2','v_bl',NULL,   'seats_free','Still space upstairs','user',   datetime('now','-14 minutes')),
 ('a3','v_bl',NULL,   'seats_free',NULL,'user',                     datetime('now','-41 minutes')),
 ('a4','v_wellcome','u_maya','filling_up','Sofas gone, desks left','user',datetime('now','-9 minutes')),
 ('a5','v_wellcome',NULL,'filling_up',NULL,'user',                  datetime('now','-22 minutes')),
 ('a6','v_bloomsbury','u_tom','seats_free','Window bar free','operator',datetime('now','-11 minutes')),
 ('a7','v_bloomsbury',NULL,'filling_up',NULL,'user',                datetime('now','-35 minutes')),
 ('a8','v_bm',NULL,   'no_seats','Every bench taken','user',        datetime('now','-4 minutes')),
 ('a9','v_bm',NULL,   'no_seats',NULL,'user',                       datetime('now','-19 minutes')),
 ('a10','v_ozone',NULL,'filling_up',NULL,'user',                    datetime('now','-12 minutes')),
 ('a11','v_barbican',NULL,'seats_free','Foyer is dead quiet','user', datetime('now','-7 minutes')),
 -- intentionally stale (outside the 90-minute window) to prove decay to "unknown"
 ('a12','v_waterstones',NULL,'seats_free',NULL,'user',              datetime('now','-3 hours')),
 ('a13','v_building',NULL,'filling_up',NULL,'user',                 datetime('now','-2 hours'));

-- ---------------------------------------------------------------- reviews --
-- Venues with >=3 published reviews get a Perch Score; the rest show "New".

INSERT INTO reviews (
  id, venue_id, user_id, rating, wifi, power, quiet, welcome,
  title, body, visited_on, spend_gbp, status, helpful_count, created_at
) VALUES

 ('r1','v_bl','u_maya',5,5,5,5,5,'The benchmark',
  'Worked here for four hours without anyone raising an eyebrow. Sockets along the entire mezzanine wall, WiFi held up on video calls, and the silence is real. Only downside is you must leave your bag at the cloakroom.',
  date('now','-9 days'),0.0,'published',12,datetime('now','-9 days')),

 ('r2','v_bl',NULL,4,5,4,5,4,'Reliable for a long session',
  'Second visit this month. Gets busy around 11 but people cycle through quickly. Bring a keep-cup if you want to avoid the café queue.',
  date('now','-16 days'),4.20,'published',7,datetime('now','-16 days')),

 ('r3','v_bl',NULL,5,4,5,5,5,'Quietest place in Bloomsbury',
  'Honestly better than most coworking spaces I have paid for. The staff are used to laptops and there is a water fountain on every floor.',
  date('now','-23 days'),0.0,'published',9,datetime('now','-23 days')),

 ('r4','v_wellcome','u_maya',5,4,4,5,5,'Gorgeous and genuinely free',
  'Nobody asked me to buy anything and I stayed three hours. The circular desks are comfortable but power is only on the outer ring, so arrive early for those seats.',
  date('now','-5 days'),0.0,'published',15,datetime('now','-5 days')),

 ('r5','v_wellcome',NULL,4,3,3,5,5,'Calm, but plug hunting',
  'Beautiful room, very quiet, WiFi is fine for browsing and Slack but I would not trust it for a big upload. Go for the atmosphere, not the hardware.',
  date('now','-12 days'),0.0,'published',4,datetime('now','-12 days')),

 ('r6','v_wellcome',NULL,5,4,4,5,5,'My new default',
  'Free, quiet, central, and the café downstairs does a decent lunch. What more do you want.',
  date('now','-19 days'),6.50,'published',6,datetime('now','-19 days')),

 ('r7','v_wellcome',NULL,3,3,2,4,4,'Lovely but limited power',
  'Went on a Saturday and every socket seat was taken by 11am. Still worth it if you charged beforehand.',
  date('now','-26 days'),0.0,'published',2,datetime('now','-26 days')),

 ('r8','v_bloomsbury','u_maya',4,4,3,4,4,'Small but welcoming',
  'Asked if it was OK to work and got a yes and a smile. They do ask you to give up the big table at 12:30, which is fair. Flat white is excellent.',
  date('now','-3 days'),3.50,'published',5,datetime('now','-3 days')),

 ('r9','v_bloomsbury',NULL,4,4,2,3,4,'Fine off-peak only',
  'Great before 11am. After that you are in the way and you can feel it. Power is one socket by the window bar.',
  date('now','-11 days'),3.80,'published',3,datetime('now','-11 days')),

 ('r10','v_bloomsbury',NULL,5,4,3,4,5,'My local office',
  'Been coming weekly for two months. Consistent, kind staff, and the WiFi password is on the wall so you do not have to ask.',
  date('now','-21 days'),3.50,'published',8,datetime('now','-21 days')),

 ('r11','v_ozone',NULL,3,5,3,2,2,'Great coffee, wrong vibe for work',
  'Delicious coffee and fast WiFi, but at Friday lunch a member of staff politely asked me to give up the table. Fair enough — it is a restaurant at that point.',
  date('now','-8 days'),4.00,'published',11,datetime('now','-8 days')),

 ('r12','v_ozone',NULL,4,5,3,3,3,'Good downstairs',
  'The long communal table downstairs is a different world from upstairs. Worked two hours without issue on a Tuesday.',
  date('now','-15 days'),4.50,'published',4,datetime('now','-15 days')),

 ('r13','v_barbican',NULL,4,4,3,4,5,'Best-kept secret',
  'Huge foyer, nobody bothers you, and there is a free water tap by the cloakroom. The WiFi is the weak point — it drops in the far corner.',
  date('now','-6 days'),0.0,'published',6,datetime('now','-6 days')),

 -- Hidden by moderation: demonstrates the admin queue and the auto-hide rule
 ('r14','v_bloomsbury',NULL,1,1,1,1,1,'AVOID',
  'Total scam, do not go here, the owner is a crook and the wifi does not work at all, also they overcharged me twice and refused a refund.',
  date('now','-2 days'),NULL,'hidden',0,datetime('now','-2 days'));

-- ----------------------------------------------------------------- offers --

INSERT INTO offers (
  id, venue_id, created_by, kind, title, body, cta_label, cta_url,
  starts_at, ends_at, status, impressions, clicks, reviewed_by, reviewed_at, created_at
) VALUES
 ('o1','v_bloomsbury','u_tom','offer','Filter coffee £1 after 2pm',
  'Afternoon desk workers get filter coffee for a pound. Just mention Perch.',
  'See the venue','/venue/bloomsbury-coffee-house',
  datetime('now','-6 days'), datetime('now','+21 days'), 'active', 412, 38, 'u_sam', datetime('now','-6 days'), datetime('now','-7 days')),

 ('o2','v_barbican','u_sam','sponsored','Quiet foyer, free to sit',
  'Weekday afternoons in the Barbican foyer are the quietest free workspace in the City.',
  'View venue','/venue/barbican-kitchen',
  datetime('now','-3 days'), datetime('now','+11 days'), 'active', 1180, 96, 'u_sam', datetime('now','-3 days'), datetime('now','-4 days')),

 -- awaiting admin approval: the "advertise" flow from the operator console
 ('o3','v_ozone','u_tom','sponsored','Downstairs communal table',
  'Long table, fast WiFi, two hours of laptop-friendly space before the lunch rush.',
  'View venue','/venue/ozone-leonard-street',
  datetime('now','+1 day'), datetime('now','+15 days'), 'pending_review', 0, 0, NULL, NULL, datetime('now','-4 hours')),

 ('o4','v_bloomsbury','u_tom','offer','Pastry and coffee £5',
  'Before 10am, any pastry plus a coffee for five pounds.',
  'See the venue','/venue/bloomsbury-coffee-house',
  datetime('now','-20 days'), datetime('now','-2 days'), 'expired', 890, 71, 'u_sam', datetime('now','-20 days'), datetime('now','-21 days'));

-- ------------------------------------------------------- saved and reports --

INSERT INTO saved_venues (user_id, venue_id, created_at) VALUES
 ('u_maya','v_bl',      datetime('now','-8 days')),
 ('u_maya','v_wellcome',datetime('now','-2 days')),
 ('u_maya','v_barbican',datetime('now','-1 days'));

INSERT INTO content_reports (id, reporter_id, subject_type, subject_id, reason, detail, status, created_at) VALUES
 ('cr1','u_maya','review','r14','offensive','Reads like a personal attack, not a review of the venue.','open',datetime('now','-2 hours')),
 ('cr2','u_tom', 'review','r14','inaccurate','I am the owner and none of this happened. Happy to discuss with a moderator.','open',datetime('now','-95 minutes')),
 ('cr3','u_maya','venue', 'v_pancras','not_free','They asked me to leave because I had not ordered — the listing says free.','actioned',datetime('now','-6 days'));

-- --------------------------------------------------------------- analytics --

INSERT INTO analytics_events (id, type, venue_id, user_id, meta, created_at) VALUES
 ('e1','view','v_bloomsbury','u_maya','{"src":"search"}',      datetime('now','-2 hours')),
 ('e2','directions_click','v_bloomsbury','u_maya',NULL,        datetime('now','-118 minutes')),
 ('e3','checkin','v_bloomsbury','u_tom',NULL,                  datetime('now','-11 minutes')),
 ('e4','view','v_bl',NULL,'{"src":"search"}',                  datetime('now','-3 hours')),
 ('e5','view','v_bl',NULL,'{"src":"map"}',                     datetime('now','-5 hours')),
 ('e6','directions_click','v_bl',NULL,NULL,                    datetime('now','-9 hours')),
 ('e7','offer_impression','v_barbican',NULL,'{"offer_id":"o2"}',datetime('now','-4 hours')),
 ('e8','offer_click','v_barbican',NULL,'{"offer_id":"o2"}',    datetime('now','-4 hours')),
 ('e9','review_posted','v_bloomsbury','u_maya',NULL,           datetime('now','-3 days')),
 ('e10','search',NULL,NULL,'{"q":"quiet with power","lat":51.5246,"lng":-0.1340}',datetime('now','-40 minutes')),
 ('e11','search',NULL,NULL,'{"q":"","lat":51.5246,"lng":-0.1340}',                datetime('now','-90 minutes'));

-- -------------------------------------------------------------- audit log --

INSERT INTO audit_log (id, actor_id, actor_email, action, subject_type, subject_id, after_json, created_at) VALUES
 ('au1','u_sam','sam@perch.demo','venue.approve','venue','v_barbican','{"status":"published"}',datetime('now','-18 days')),
 ('au2','u_sam','sam@perch.demo','venue.verify','venue','v_bl','{"verified":1}',              datetime('now','-30 days')),
 ('au3','u_sam','sam@perch.demo','review.hide','review','r14','{"status":"hidden","reason":"reported x2"}',datetime('now','-100 minutes')),
 ('au4','u_priya','priya@perch.demo','venue.update','venue','v_bl','{"quiet":5}',             datetime('now','-12 days'));

-- ===========================================================================
--  Sanity check after seeding — expect 11 venues, 4 published-with-score, etc.
-- ===========================================================================
-- SELECT status, COUNT(*) FROM venues GROUP BY status;
-- SELECT venue_id, review_count, perch_score FROM v_venue_stats ORDER BY review_count DESC;
-- SELECT venue_id, state, age_min, report_count FROM v_venue_live;
-- SELECT item_type, COUNT(*) FROM v_moderation_queue GROUP BY item_type;
