import { PrismaClient, UserRole, OrganizationType, ItemType, ItemStatus } from "@prisma/client";

const prisma = new PrismaClient();

export const DEFAULT_ZONES = [
  { id: "zone-lib", name: "Main Library & Study Commons", lat: 37.4275, lng: -122.1697, radiusMeters: 180 },
  { id: "zone-eng", name: "Engineering Quad & Labs", lat: 37.4289, lng: -122.1731, radiusMeters: 220 },
  { id: "zone-union", name: "Student Union & Dining Hall", lat: 37.4241, lng: -122.1705, radiusMeters: 160 },
  { id: "zone-gym", name: "Athletics & Recreation Center", lat: 37.4312, lng: -122.1642, radiusMeters: 250 },
  { id: "zone-sci", name: "Science & Lecture Hall", lat: 37.4263, lng: -122.1718, radiusMeters: 150 },
];

export const DEFAULT_DROP_POINTS = [
  {
    id: "drop-sec",
    name: "Campus Security Dispatch Desk",
    location: "Building 10, Ground Floor Lobby",
    hours: "24/7",
    lat: 37.4268,
    lng: -122.1701,
  },
  {
    id: "drop-lib",
    name: "Main Library Information & Lost-and-Found Desk",
    location: "Main Library Entrance, Desk B",
    hours: "07:00 - 23:00",
    lat: 37.4275,
    lng: -122.1697,
  },
  {
    id: "drop-union",
    name: "Student Union Welcome Center",
    location: "Student Union Room 104",
    hours: "08:00 - 21:00",
    lat: 37.4241,
    lng: -122.1705,
  },
];

async function main() {
  const org = await prisma.organization.upsert({
    where: { id: "org-campus-main" },
    update: {},
    create: {
      id: "org-campus-main",
      name: "Pacific Crest University",
      type: OrganizationType.UNIVERSITY,
      zones: DEFAULT_ZONES,
      safeDropPoints: DEFAULT_DROP_POINTS,
    },
  });

  const admin = await prisma.user.upsert({
    where: { email: "security@pacificcrest.edu" },
    update: {},
    create: {
      id: "user-admin-1",
      name: "Chief Elena Vance",
      email: "security@pacificcrest.edu",
      phone: "+1-555-0100",
      role: UserRole.ADMIN,
      organizationId: org.id,
      trustScore: 100,
    },
  });

  const finder = await prisma.user.upsert({
    where: { email: "maya.lin@pacificcrest.edu" },
    update: {},
    create: {
      id: "user-finder-1",
      name: "Maya Lin",
      email: "maya.lin@pacificcrest.edu",
      phone: "+1-555-0142",
      role: UserRole.USER,
      organizationId: org.id,
      trustScore: 98,
    },
  });

  const owner = await prisma.user.upsert({
    where: { email: "alex.rivera@pacificcrest.edu" },
    update: {},
    create: {
      id: "user-owner-1",
      name: "Alex Rivera",
      email: "alex.rivera@pacificcrest.edu",
      phone: "+1-555-0188",
      role: UserRole.USER,
      organizationId: org.id,
      trustScore: 95,
    },
  });

  await prisma.itemReport.upsert({
    where: { id: "seed-found-airpods" },
    update: {},
    create: {
      id: "seed-found-airpods",
      type: ItemType.FOUND,
      status: ItemStatus.OPEN,
      userId: finder.id,
      organizationId: org.id,
      title: "Apple AirPods Pro in Clear Silicone Case",
      rawDescription: "Found near the 2nd floor quiet study tables. Has a small carabiner clip.",
      aiExtractedMetadata: {
        category: "Electronics",
        brand: "Apple",
        color_primary: "White",
        color_secondary: "Silver",
        material: "Plastic / Silicone",
        visible_serial_or_id: null,
        distinctive_marks: ["Clear silicone protective case", "Silver carabiner clip"],
      },
      privateMetadata: {
        hidden_details: "Engraved initials 'A.R.' inside the charging lid; yellow star sticker on the back.",
      },
      imageUrls: [],
      locationName: "Main Library 2nd Floor",
      latitude: 37.4276,
      longitude: -122.1695,
      zoneId: "zone-lib",
      incidentTimestamp: new Date(Date.now() - 1000 * 60 * 60 * 5),
    },
  });

  await prisma.itemReport.upsert({
    where: { id: "seed-lost-jacket" },
    update: {},
    create: {
      id: "seed-lost-jacket",
      type: ItemType.LOST,
      status: ItemStatus.OPEN,
      userId: owner.id,
      organizationId: org.id,
      title: "Black Patagonia Nano Puff Jacket",
      rawDescription: "Left on a bench outside the Engineering Quad after afternoon lab.",
      aiExtractedMetadata: {
        category: "Apparel",
        brand: "Patagonia",
        color_primary: "Black",
        color_secondary: null,
        material: "Ripstop Nylon",
        visible_serial_or_id: null,
        distinctive_marks: ["Size Medium", "Small stitched patch near left cuff"],
      },
      privateMetadata: {
        hidden_details: "Blue transit pass and a brass locker key inside the zippered inner chest pocket.",
      },
      imageUrls: [],
      locationName: "Engineering Quad West Bench",
      latitude: 37.4288,
      longitude: -122.173,
      zoneId: "zone-eng",
      incidentTimestamp: new Date(Date.now() - 1000 * 60 * 60 * 12),
    },
  });

  console.log("Seeded organization, users, and sample reports:", {
    org: org.name,
    admin: admin.email,
    finder: finder.email,
    owner: owner.email,
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
