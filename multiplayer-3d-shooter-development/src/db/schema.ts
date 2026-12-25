import { pgTable, text, integer, jsonb, timestamp } from "drizzle-orm/pg-core";

export const players = pgTable("players", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  coins: integer("coins").notNull().default(2500),
  xp: integer("xp").notNull().default(0),
  kills: integer("kills").notNull().default(0),
  deaths: integer("deaths").notNull().default(0),
  headshots: integer("headshots").notNull().default(0),
  matches: integer("matches").notNull().default(0),
  wins: integer("wins").notNull().default(0),
  storyProgress: integer("story_progress").notNull().default(0),
  owned: jsonb("owned").$type<string[]>().notNull(),
  loadout: jsonb("loadout").$type<string[]>().notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type PlayerRow = typeof players.$inferSelect;
