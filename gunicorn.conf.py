import os

bind = f"0.0.0.0:{os.getenv('PORT', '10000')}"
workers = 1          # fits a 512 MB instance; threads handle concurrent requests
threads = 4
timeout = 60
accesslog = "-"
errorlog = "-"
# Search text can contain mobile numbers, so log the path without the query string.
access_log_format = '%(m)s %(U)s %(s)s %(L)ss'
