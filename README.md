# BookBin - IT 340 Project

Konrad Sikorski - IT 340, Fall 2026

BookBin is a book search website. You make an account, verify your email, log in, and search for books by title or author using the Open Library API. You can rate and comment on books and save them to your own reading list.

## Setup
3 Ubuntu VMs on a VMware host-only network (VMnet1, 192.168.50.0/24):

| VM | IP | What it runs |
|---|---|---|
| Front-End | 192.168.50.10 | nginx, the web pages, and the email script (only VM with internet) |
| Back-End | 192.168.50.20 | Node.js + Express on port 3000 |
| Database | 192.168.50.30 | MongoDB on port 27017 |

nginx on the Front-End forwards /api/ requests to the Back-End.

## Milestone 1: Front-End
- frontend/index.html, login.html, register.html, style.css

## Milestone 2: Authentication
- backend/server.js - register and login
- Passwords are hashed with Node's built-in crypto module (random salt + scrypt hash)
- Usernames are trimmed, made lowercase, and can only have letters and numbers (input sanitization)
- All input is turned into plain text with String() so it can't be used for injection

## Milestone 3: Full Website
- Search books with the Open Library API, then sort by title, newest or oldest, and filter by year or books with covers
- Ratings and comments: 1 to 5 stars and a comment on any book (ratings collection)
- Personal reading list: each user saves and removes their own books (readinglist collection, readinglist.html)
- Email verification: new accounts get a random 6-digit code and can't log in until they enter it on verify.html
- scripts/send-codes.sh - bash script that runs every minute with cron on the Front-End. It gets new codes from the back-end and emails them through Gmail with curl. The Gmail password is in a locked file on the VM (/etc/bookbin/mail.conf, chmod 600), not in this repo.

## Firewall (UFW)
| VM | Allowed in |
|---|---|
| Front-End | port 80 from anyone (website), port 22 from my laptop only |
| Back-End | ports 3000 and 22 from the Front-End only |
| Database | ports 27017 and 22 from the Back-End only |

## Logs
System logs:
- /var/log/nginx/access.log (Front-End) - every web request
- /var/log/mongodb/mongod.log (Database)
- /var/log/auth.log (all VMs) - logins and sudo use

Custom logs:
- /var/log/bookbin.log (Back-End) - every register, login, verify, rating and reading list change, with the time, IP, username and the salted password hash. The real password is never logged.
- /var/log/bookbin_mail.log (Front-End) - every verification email the cron script sends. The code is never logged.

## AI Usage
I used Claude to help with the HTML, CSS, JavaScript, the back-end code, and the bash email script. I built each file in VS Code one piece at a time, and Claude gave me the code for each piece and explained what it does so I understand it. I set up the VMs, network, firewall, MongoDB, nginx and cron myself by following the lectures and labs, with Claude walking me through the steps. The page layout is based on the mockups in my proposal.