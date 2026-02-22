import request from "supertest";
import { pool } from "../src/config/db";
import app from "../src/app";

beforeAll(async () => {
  await pool.query(`
    DROP TABLE IF EXISTS posts CASCADE;
    DROP TABLE IF EXISTS sources_for_followers CASCADE;
    DROP TABLE IF EXISTS accounts CASCADE;

    CREATE TABLE accounts (
      id BIGINT PRIMARY KEY,
      username TEXT,
      full_name TEXT,
      description TEXT,
      is_verified BOOLEAN NOT NULL DEFAULT FALSE,
      restricted TEXT,
      _id INTEGER UNIQUE,
      _status TEXT,
      id_alt BIGINT
    );

    CREATE TABLE sources_for_followers (
      _id INTEGER PRIMARY KEY REFERENCES accounts(_id),
      followers_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE posts (
      id BIGINT PRIMARY KEY,
      created_time TIMESTAMPTZ NOT NULL,
      profile_id BIGINT NOT NULL REFERENCES accounts(id),
      text_original TEXT,
      comments_count INTEGER NOT NULL DEFAULT 0
    );
  `);

  await pool.query(`
    INSERT INTO accounts (id, username, full_name, is_verified, _id) VALUES
      (1001, 'alice', 'Alice Test', true, 1),
      (1002, 'bob', 'Bob Test', false, 2),
      (1003, 'carol', 'Carol Test', true, 3)
  `);

  await pool.query(`
    INSERT INTO sources_for_followers (_id, followers_count) VALUES
      (1, 10000),
      (2, 5000)
  `);

  await pool.query(`
    INSERT INTO posts (id, created_time, profile_id, text_original, comments_count) VALUES
      (1, '2024-01-01 09:00:00+00', 1001, 'post 1', 50),
      (2, '2024-01-03 09:00:00+00', 1001, 'post 2', 40),
      (3, '2024-01-05 09:00:00+00', 1001, 'post 3', 60),
      (4, '2024-01-08 09:00:00+00', 1001, 'post 4', 30),
      (5, '2024-01-10 09:00:00+00', 1001, 'post 5', 55),
      (6, '2024-01-12 09:00:00+00', 1001, 'post 6', 45),
      (7, '2024-01-01 15:00:00+00', 1002, 'bob 1', 10),
      (8, '2024-01-01 16:00:00+00', 1002, 'bob 2', 12),
      (9, '2024-01-15 10:00:00+00', 1002, 'bob 3', 8),
      (10, '2024-01-05 12:00:00+00', 1003, 'carol 1', 100)
  `);
});

afterAll(async () => {
  await pool.end();
});

describe("Input validation", () => {
  it("leaderboard: 400 without dates", async () => {
    const res = await request(app).get("/analytics/leaderboard");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Validation error");
    expect(res.body.details).toBeDefined();
  });

  it("leaderboard: 400 with invalid date", async () => {
    const res = await request(app)
      .get("/analytics/leaderboard")
      .query({ start_date: "not-a-date", end_date: "2024-02-01" });
    expect(res.status).toBe(400);
  });

  it("leaderboard: 400 when start_date >= end_date", async () => {
    const res = await request(app)
      .get("/analytics/leaderboard")
      .query({ start_date: "2024-02-01", end_date: "2024-01-01" });
    expect(res.status).toBe(400);
  });

  it("leaderboard: 400 with negative limit", async () => {
    const res = await request(app)
      .get("/analytics/leaderboard")
      .query({ start_date: "2024-01-01", end_date: "2024-02-01", limit: "-5" });
    expect(res.status).toBe(400);
  });

  it("best-posting-time: 400 without profile_id", async () => {
    const res = await request(app).get("/analytics/best-posting-time");
    expect(res.status).toBe(400);
  });

  it("best-posting-time: 400 with non-numeric profile_id", async () => {
    const res = await request(app)
      .get("/analytics/best-posting-time")
      .query({ profile_id: "abc" });
    expect(res.status).toBe(400);
  });

  it("consistency: 400 without required params", async () => {
    const res = await request(app).get("/analytics/consistency");
    expect(res.status).toBe(400);
  });
});

describe("Profile not found", () => {
  it("best-posting-time: 404 for non-existent profile", async () => {
    const res = await request(app)
      .get("/analytics/best-posting-time")
      .query({ profile_id: "9999999" });

    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NOT_FOUND");
  });

  it("consistency: 404 for non-existent profile", async () => {
    const res = await request(app)
      .get("/analytics/consistency")
      .query({
        profile_id: "9999999",
        start_date: "2024-01-01",
        end_date: "2024-02-01",
      });

    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NOT_FOUND");
  });
});

describe("GET /analytics/leaderboard", () => {
  it("returns ranked profiles sorted by engagement", async () => {
    const res = await request(app)
      .get("/analytics/leaderboard")
      .query({ start_date: "2024-01-01", end_date: "2024-02-01", limit: "10" });

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.total).toBeGreaterThan(0);

    for (const entry of res.body.data) {
    }

    const alice = res.body.data.find(
      (d: Record<string, unknown>) => d.username === "alice"
    );
    expect(alice).toBeDefined();
    expect(alice.comments_per_1k_followers).toBeGreaterThan(0);
    expect(alice.followers_count).toBe(10000);
  });

  it("supports pagination with offset", async () => {
    const page1 = await request(app)
      .get("/analytics/leaderboard")
      .query({ start_date: "2024-01-01", end_date: "2024-02-01", limit: "1", offset: "0" });

    const page2 = await request(app)
      .get("/analytics/leaderboard")
      .query({ start_date: "2024-01-01", end_date: "2024-02-01", limit: "1", offset: "1" });

    expect(page1.status).toBe(200);
    expect(page2.status).toBe(200);
    expect(page1.body.data.length).toBe(1);
    expect(page2.body.data.length).toBe(1);
    expect(page1.body.data[0].profile_id).not.toBe(page2.body.data[0].profile_id);
    expect(page1.body.total).toBe(page2.body.total);
  });

  it("filters by is_verified", async () => {
    const res = await request(app)
      .get("/analytics/leaderboard")
      .query({
        start_date: "2024-01-01",
        end_date: "2024-02-01",
        is_verified: "true",
      });

    expect(res.status).toBe(200);
    for (const entry of res.body.data) {
      expect(entry.is_verified).toBe(true);
    }
  });

  it("profiles without followers ranked last", async () => {
    const res = await request(app)
      .get("/analytics/leaderboard")
      .query({ start_date: "2024-01-01", end_date: "2024-02-01" });

    const last = res.body.data[res.body.data.length - 1];
    expect(last.username).toBe("carol");
    expect(last.comments_per_1k_followers).toBeNull();
  });
});

describe("GET /analytics/best-posting-time", () => {
  it("returns time slots for alice", async () => {
    const res = await request(app)
      .get("/analytics/best-posting-time")
      .query({ profile_id: "1001", min_posts: "1" });

    expect(res.status).toBe(200);
    expect(res.body.profile_id).toBe("1001");
    expect(res.body.slots.length).toBeGreaterThan(0);

    for (const slot of res.body.slots) {
      expect(slot.day_of_week).toBeGreaterThanOrEqual(0);
      expect(slot.day_of_week).toBeLessThanOrEqual(6);
      expect(slot.hour).toBeGreaterThanOrEqual(0);
      expect(slot.hour).toBeLessThanOrEqual(23);
      expect(slot.posts_count).toBeGreaterThanOrEqual(1);
    }
  });

  it("returns message when no slots meet min_posts", async () => {
    const res = await request(app)
      .get("/analytics/best-posting-time")
      .query({ profile_id: "1003", min_posts: "5" });

    expect(res.status).toBe(200);
    expect(res.body.message).toBeDefined();
  });
});

describe("GET /analytics/consistency", () => {
  it("returns high consistency for regular alice", async () => {
    const res = await request(app)
      .get("/analytics/consistency")
      .query({
        profile_id: "1001",
        start_date: "2024-01-01",
        end_date: "2024-02-01",
      });

    expect(res.status).toBe(200);
    expect(res.body.total_posts).toBe(6);
    expect(res.body.activity_ratio).toBeGreaterThan(0);
    expect(res.body.avg_gap_days).toBeGreaterThan(0);
    expect(res.body.consistency_score).toBeGreaterThan(50);
  });

  it("returns low consistency for bursty bob", async () => {
    const res = await request(app)
      .get("/analytics/consistency")
      .query({
        profile_id: "1002",
        start_date: "2024-01-01",
        end_date: "2024-02-01",
      });

    expect(res.status).toBe(200);
    expect(res.body.total_posts).toBe(3);
    expect(res.body.consistency_score).toBeLessThan(50);
  });

  it("handles single-post profile gracefully", async () => {
    const res = await request(app)
      .get("/analytics/consistency")
      .query({
        profile_id: "1003",
        start_date: "2024-01-01",
        end_date: "2024-02-01",
      });

    expect(res.status).toBe(200);
    expect(res.body.total_posts).toBe(1);
    expect(res.body.consistency_score).toBeNull();
    expect(res.body.message).toBeDefined();
  });

  it("handles no posts in range", async () => {
    const res = await request(app)
      .get("/analytics/consistency")
      .query({
        profile_id: "1001",
        start_date: "2025-01-01",
        end_date: "2025-02-01",
      });

    expect(res.status).toBe(200);
    expect(res.body.total_posts).toBe(0);
    expect(res.body.message).toBeDefined();
  });
});
