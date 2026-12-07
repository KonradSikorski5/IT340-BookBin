const express = require("express");
const { MongoClient } = require("mongodb");
const crypto = require("crypto");
const fs = require("fs");

const app = express();
app.use(express.json());

const client = new MongoClient("mongodb://192.168.50.30:27017");
let users;
let ratings;
let readinglist;

client.connect().then(() => {
  users = client.db("bookbin").collection("users");
  ratings = client.db("bookbin").collection("ratings");
  readinglist = client.db("bookbin").collection("readinglist");
  console.log("Connected to MongoDB");
});

function writeLog(req, text) {
  const ip = req.headers["x-real-ip"] || req.socket.remoteAddress;
  const line = new Date().toISOString() + " ip=" + ip + " " + text;
  console.log(line);
  try {
    fs.appendFileSync("/var/log/bookbin.log", line + "\n");
  } catch (err) {
    console.log("Could not write to /var/log/bookbin.log");
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return salt + ":" + hash;
}

function checkPassword(password, saved) {
  const parts = saved.split(":");
  const salt = parts[0];
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return hash === parts[1];
}

function cleanUsername(name) {
  return String(name).trim().toLowerCase();
}

function isValidUsername(name) {
  return /^[a-z0-9]{3,20}$/.test(name);
}

function isValidEmail(email) {
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email);
}

function isValidBookId(id) {
  return /^\/works\/OL[0-9]+W$/.test(id);
}

app.get("/", (req, res) => {
  res.send("BookBin back-end is running");
});

app.post("/register", async (req, res) => {
  const username = cleanUsername(req.body.username);
  const email = String(req.body.email).trim();
  const password = String(req.body.password);

  if (!isValidUsername(username)) {
    writeLog(req, "REGISTER_REJECTED bad username");
    return res.json({ message: "Username must be 3-20 letters or numbers only" });
  }
  if (!isValidEmail(email)) {
    writeLog(req, "REGISTER_REJECTED bad email");
    return res.json({ message: "Please enter a valid email" });
  }

  const existing = await users.findOne({ username: username });
  if (existing) {
    writeLog(req, "REGISTER_REJECTED user=" + username + " already taken");
    return res.json({ message: "Username already taken" });
  }

  const hashed = hashPassword(password);
  const code = crypto.randomInt(100000, 1000000).toString();

  await users.insertOne({
    username: username,
    email: email,
    password: hashed,
    verified: false,
    code: code,
    codeSent: false
  });

  writeLog(req, "REGISTER user=" + username + " hash=" + hashed + " verified=no");
  res.json({ message: "Account created" });
});

app.post("/verify", async (req, res) => {
  const username = cleanUsername(req.body.username);
  const code = String(req.body.code).trim();

  if (!isValidUsername(username)) {
    return res.json({ message: "Wrong username or code" });
  }

  const user = await users.findOne({ username: username });
  if (!user || user.verified !== false || user.code !== code) {
    writeLog(req, "VERIFY_FAILED user=" + username);
    return res.json({ message: "Wrong username or code" });
  }

  await users.updateOne(
    { username: username },
    { $set: { verified: true }, $unset: { code: "" } }
  );

  writeLog(req, "VERIFY_SUCCESS user=" + username);
  res.json({ message: "Email verified" });
});

app.get("/pending-emails", async (req, res) => {
  if (req.headers["x-real-ip"]) {
    writeLog(req, "PENDING_EMAILS_BLOCKED came through the website");
    return res.status(403).send("Not allowed\n");
  }

  const pending = await users.find({ verified: false, codeSent: false }).toArray();
  let lines = "";
  for (const user of pending) {
    await users.updateOne({ username: user.username }, { $set: { codeSent: true } });
    lines = lines + user.username + " " + user.email + " " + user.code + "\n";
  }

  if (pending.length > 0) {
    writeLog(req, "PENDING_EMAILS handed " + pending.length + " code(s) to the email script");
  }
  res.type("text/plain").send(lines);
});

app.post("/login", async (req, res) => {
  const username = cleanUsername(req.body.username);
  const password = String(req.body.password);

  if (!isValidUsername(username)) {
    writeLog(req, "LOGIN_FAILED bad username");
    return res.json({ message: "Incorrect username or password" });
  }

  const user = await users.findOne({ username: username });
  if (!user || !checkPassword(password, user.password)) {
    writeLog(req, "LOGIN_FAILED user=" + username);
    return res.json({ message: "Incorrect username or password" });
  }

  if (user.verified === false) {
    writeLog(req, "LOGIN_BLOCKED user=" + username + " email not verified");
    return res.json({ message: "Please verify your email first" });
  }

  writeLog(req, "LOGIN_SUCCESS user=" + username + " hash=" + user.password);
  res.json({ message: "Login successful", username: username });
});

app.post("/ratings", async (req, res) => {
  const username = cleanUsername(req.body.username);
  const bookId = String(req.body.bookId);
  const title = String(req.body.title).slice(0, 200);
  const stars = Number(req.body.stars);
  const comment = String(req.body.comment).trim().slice(0, 300);

  if (!isValidUsername(username) || !isValidBookId(bookId)) {
    return res.json({ message: "Invalid rating" });
  }
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    return res.json({ message: "Stars must be 1 to 5" });
  }

  const user = await users.findOne({ username: username });
  if (!user) {
    return res.json({ message: "You must be logged in to rate" });
  }

  await ratings.insertOne({
    username: username,
    bookId: bookId,
    title: title,
    stars: stars,
    comment: comment,
    date: new Date()
  });

  writeLog(req, "RATING user=" + username + " book=" + bookId + " stars=" + stars);
  res.json({ message: "Rating saved" });
});

app.get("/ratings", async (req, res) => {
  const bookId = String(req.query.bookId);
  if (!isValidBookId(bookId)) {
    return res.json({ average: 0, count: 0, ratings: [] });
  }

  const list = await ratings.find({ bookId: bookId }).sort({ date: -1 }).toArray();
  let total = 0;
  for (const r of list) {
    total = total + r.stars;
  }
  const average = list.length ? (total / list.length).toFixed(1) : 0;

  res.json({
    average: average,
    count: list.length,
    ratings: list.map(r => ({ username: r.username, stars: r.stars, comment: r.comment }))
  });
});

app.post("/readinglist", async (req, res) => {
  const username = cleanUsername(req.body.username);
  const bookId = String(req.body.bookId);
  const title = String(req.body.title).slice(0, 200);
  const author = String(req.body.author).slice(0, 100);
  const year = String(req.body.year).slice(0, 10);
  const coverId = Number(req.body.coverId) || 0;

  if (!isValidUsername(username) || !isValidBookId(bookId)) {
    return res.json({ message: "Invalid book" });
  }

  const user = await users.findOne({ username: username });
  if (!user) {
    return res.json({ message: "You must be logged in" });
  }

  const already = await readinglist.findOne({ username: username, bookId: bookId });
  if (already) {
    return res.json({ message: "Already in your reading list" });
  }

  await readinglist.insertOne({
    username: username,
    bookId: bookId,
    title: title,
    author: author,
    year: year,
    coverId: coverId,
    date: new Date()
  });

  writeLog(req, "READINGLIST_ADD user=" + username + " book=" + bookId);
  res.json({ message: "Added to your reading list" });
});

app.get("/readinglist", async (req, res) => {
  const username = cleanUsername(req.query.username);
  if (!isValidUsername(username)) {
    return res.json({ books: [] });
  }

  const books = await readinglist.find({ username: username }).sort({ date: -1 }).toArray();
  res.json({
    books: books.map(b => ({
      bookId: b.bookId,
      title: b.title,
      author: b.author,
      year: b.year,
      coverId: b.coverId
    }))
  });
});

app.post("/readinglist/remove", async (req, res) => {
  const username = cleanUsername(req.body.username);
  const bookId = String(req.body.bookId);

  if (!isValidUsername(username) || !isValidBookId(bookId)) {
    return res.json({ message: "Invalid book" });
  }

  await readinglist.deleteOne({ username: username, bookId: bookId });
  writeLog(req, "READINGLIST_REMOVE user=" + username + " book=" + bookId);
  res.json({ message: "Removed from your reading list" });
});

app.listen(3000, () => {
  console.log("Server running on port 3000");
});