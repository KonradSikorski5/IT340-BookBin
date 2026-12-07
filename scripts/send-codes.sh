#!/bin/bash
# BookBin email script - runs every minute from cron on the Front-End.
# Gets new verification codes from the Back-End and emails them with Gmail.

source /etc/bookbin/mail.conf
LOG=/var/log/bookbin_mail.log
MAIL=/tmp/bookbin_mail.txt

curl -s http://192.168.50.20:3000/pending-emails | while read username email code
do
  if [ -z "$code" ]; then
    continue
  fi

  cat > $MAIL << EOF
From: BookBin <$GMAIL_USER>
To: $email
Subject: Your BookBin verification code

Hi $username,

Your BookBin verification code is: $code

Enter it on the BookBin Verify page to finish creating your account.
EOF

  if curl -s --ssl-reqd --crlf --url "smtps://smtp.gmail.com:465" --user "$GMAIL_USER:$GMAIL_PASS" --mail-from "$GMAIL_USER" --mail-rcpt "$email" --upload-file $MAIL; then
    echo "$(date) SENT code to $email for user=$username" >> $LOG
  else
    echo "$(date) FAILED to send to $email for user=$username" >> $LOG
  fi

  rm -f $MAIL
done