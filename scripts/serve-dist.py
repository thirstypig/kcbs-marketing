# Serves dist/ for the browser tests (npm run test:e2e).
# Python's plain `http.server` queues only 5 waiting connections and drops the rest
# (ERR_CONNECTION_RESET), which made pages with many images, like /advertisers/, fail at random.
import functools, http.server, sys

port, directory = int(sys.argv[1]), sys.argv[2]

class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 256

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

Server(('127.0.0.1', port), functools.partial(Quiet, directory=directory)).serve_forever()
