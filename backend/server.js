const express = require("express");
const { MongoClient } = require("mongodb");
const crypto = require("crypto");

const app = express();
app.use(express.json());

const client = new MongoClient("mongodb://192.168.50.30:27017");
let users;

client.connect().then(() => {
  users = client.db("bookbin").collection("users");
  console.log("Connected to MongoDB");
});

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

app.get("/", (req, res) => {
  res.send("BookBin back-end is running");
});

app.post("/register", async (req, res) => {
  const username = cleanUsername(req.body.username);
  const email = String(req.body.email).trim();
  const password = String(req.body.password);

  if (!isValidUsername(username)) {
    return res.json({ message: "Username must be 3-20 letters or numbers only" });
  }

  const existing = await users.findOne({ username: username });
  if (existing) {
    return res.json({ message: "Username already taken" });
  }

  await users.insertOne({
    username: username,
    email: email,
    password: hashPassword(password)
  });

  console.log("New account created: " + username);
  res.json({ message: "Account created" });
});

app.post("/login", async (req, res) => {
  const username = cleanUsername(req.body.username);
  const password = String(req.body.password);

  if (!isValidUsername(username)) {
    return res.json({ message: "Incorrect username or password" });
  }

  const user = await users.findOne({ username: username });
  if (!user || !checkPassword(password, user.password)) {
    console.log("Failed login: " + username);
    return res.json({ message: "Incorrect username or password" });
  }

  console.log("Login: " + username);
  res.json({ message: "Login successful", username: username });
});

app.listen(3000, () => {
  console.log("Server running on port 3000");
});