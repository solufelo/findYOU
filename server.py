import http.server
import json
import os
import urllib.parse
from datetime import datetime
import sys

# Ensure stdout is unbuffered so logs print immediately in the console
sys.stdout.reconfigure(line_buffering=True)

class RequestHandler(http.server.BaseHTTPRequestHandler):
    def end_headers(self):
        # Always inject CORS headers to prevent local development issues
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        parsed_url = urllib.parse.urlparse(self.path)
        if parsed_url.path == "/api/log_time":
            self.handle_get_log_time()
            return

        # Resolve path
        base_dir = os.path.dirname(os.path.abspath(__file__))
        static_dir = os.path.join(base_dir, "static")
        
        path = parsed_url.path
        if path == "/":
            path = "/index.html"
            
        local_path = os.path.normpath(os.path.join(static_dir, path.lstrip("/")))
        
        # Security check: Prevent directory traversal
        if not local_path.startswith(static_dir):
            self.send_error(403, "Access Denied")
            return
            
        if os.path.exists(local_path) and os.path.isfile(local_path):
            self.send_response(200)
            
            # Determine content type
            _, ext = os.path.splitext(local_path)
            mime_types = {
                ".html": "text/html",
                ".css": "text/css",
                ".js": "application/javascript",
                ".json": "application/json",
                ".png": "image/png",
                ".jpg": "image/jpeg",
                ".gif": "image/gif",
                ".svg": "image/svg+xml",
                ".ico": "image/x-icon"
            }
            content_type = mime_types.get(ext.lower(), "application/octet-stream")
            self.send_header("Content-Type", content_type)
            
            # Read and send file
            with open(local_path, "rb") as f:
                content = f.read()
            self.send_header("Content-Length", str(len(content)))
            self.end_headers()
            self.wfile.write(content)
        else:
            self.send_error(404, "File Not Found")

    def do_POST(self):
        parsed_url = urllib.parse.urlparse(self.path)
        
        if parsed_url.path == "/api/search":
            self.handle_search()
        elif parsed_url.path == "/api/track":
            self.handle_track()
        elif parsed_url.path == "/api/log_time":
            self.handle_post_log_time()
        else:
            self.send_error(404, "Endpoint Not Found")

    def handle_search(self):
        try:
            content_length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(content_length)
            params = json.loads(body.decode("utf-8"))
            
            search_term = params.get("search_term", "software engineer")
            location = params.get("location", "")
            site_names = params.get("site_names", ["indeed", "linkedin", "zip_recruiter", "glassdoor"])
            results_wanted = int(params.get("results_wanted", 20))
            country = params.get("country", "Canada")
            is_remote = bool(params.get("is_remote", False))
            
            print(f"[{datetime.now().strftime('%H:%M:%S')}] Scraping '{search_term}' in '{location}' (Remote: {is_remote}) from {site_names}...")
            
            # Import JobSpy dynamically so the server can start even before virtualenv is ready
            try:
                from jobspy import scrape_jobs
            except ImportError:
                self.send_response(500)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                response = {"error": "python-jobspy is not installed. Please run setup first."}
                self.wfile.write(json.dumps(response).encode("utf-8"))
                return
                
            # Map country to country_indeed standard
            country_indeed = "Canada"
            if country.lower() in ["usa", "united states", "us", "u.s.", "u.s.a."]:
                country_indeed = "USA"
            elif country.lower() in ["uk", "united kingdom", "gb"]:
                country_indeed = "UK"
                
            jobs = scrape_jobs(
                site_name=site_names,
                search_term=search_term,
                location=location,
                results_wanted=results_wanted,
                country_indeed=country_indeed,
                is_remote=is_remote
            )
            
            # Clean results and convert DataFrame to JSON
            # Pandas to_json(orient="records") elegantly converts NaN fields to JSON nulls
            jobs_json = jobs.to_json(orient="records", date_format="iso")
            
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(jobs_json.encode("utf-8"))
            print(f"[{datetime.now().strftime('%H:%M:%S')}] Successfully found {len(jobs)} jobs.")
            
        except Exception as e:
            print(f"[{datetime.now().strftime('%H:%M:%S')}] Error during scrape: {str(e)}")
            self.send_response(500)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            response = {"error": str(e)}
            self.wfile.write(json.dumps(response).encode("utf-8"))

    def handle_track(self):
        try:
            content_length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(content_length)
            job = json.loads(body.decode("utf-8"))
            
            title = job.get("title", "Unknown Role")
            company = job.get("company", "Unknown Company")
            location = job.get("location", "Unknown Location")
            source = job.get("source", "Direct")
            link = job.get("link", "")
            status = job.get("status", "Interested")
            notes = job.get("notes", "")
            
            # Define Obsidian vault path relative to this script
            base_dir = os.path.dirname(os.path.abspath(__file__))
            vault_tracker_path = os.path.abspath(os.path.join(base_dir, "..", "..", "vault", "Code", "Job-Tracker.md"))
            
            # Create vault and file if it does not exist
            os.makedirs(os.path.dirname(vault_tracker_path), exist_ok=True)
            if not os.path.exists(vault_tracker_path):
                with open(vault_tracker_path, "w", encoding="utf-8") as f:
                    f.write("# Job Tracker\n\n## Applications\n\n| Job Title | Company | Location | Date Added | Status | Source | Follow-up Date | Link | Notes |\n|---|---|---|---|---|---|---|---|---|\n")
            
            # Read existing file to check for duplicates
            with open(vault_tracker_path, "r", encoding="utf-8") as f:
                content = f.read()
                
            # Perform exact duplicate check on Link (if link is provided)
            if link and link.strip() in content:
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                response = {
                    "status": "already_tracked",
                    "message": f"'{title}' at {company} is already tracked in your Obsidian vault!"
                }
                self.wfile.write(json.dumps(response).encode("utf-8"))
                return
                
            # Date added
            date_str = datetime.now().strftime("%Y-%m-%d")
            
            # Helper to escape markdown pipe characters
            def esc(val):
                if not val:
                    return ""
                return str(val).replace("|", "\\|").replace("\n", " ").strip()
                
            clean_title = esc(title)
            clean_company = esc(company)
            clean_location = esc(location)
            clean_source = esc(source)
            clean_notes = esc(notes)
            clean_status = esc(status)
            clean_link = link.strip() if link else ""
            
            # Format row: | Job Title | Company | Location | Date Added | Status | Source | Follow-up Date | Link | Notes |
            row = f"| {clean_title} | {clean_company} | {clean_location} | {date_str} | {clean_status} | {clean_source} | | [Link]({clean_link}) | {clean_notes} |\n"
            
            # Ensure the file ends with a newline before appending
            if content and not content.endswith("\n"):
                row = "\n" + row
                
            with open(vault_tracker_path, "a", encoding="utf-8") as f:
                f.write(row)
                
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            response = {
                "status": "success",
                "message": f"Successfully added '{title}' at {company} to your Obsidian tracker!"
            }
            self.wfile.write(json.dumps(response).encode("utf-8"))
            print(f"[{datetime.now().strftime('%H:%M:%S')}] Tracked job: {title} at {company}")
            
        except Exception as e:
            print(f"[{datetime.now().strftime('%H:%M:%S')}] Error tracking job: {str(e)}")
            self.send_response(500)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            response = {"error": str(e)}
            self.wfile.write(json.dumps(response).encode("utf-8"))

    def handle_post_log_time(self):
        try:
            content_length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(content_length)
            params = json.loads(body.decode("utf-8"))
            
            category = params.get("category", "General")
            description = params.get("description", "")
            duration = params.get("duration", "")
            
            base_dir = os.path.dirname(os.path.abspath(__file__))
            time_log_path = os.path.join(base_dir, "time-log.md")
            
            # Create file with markdown headers if it doesn't exist
            if not os.path.exists(time_log_path):
                with open(time_log_path, "w", encoding="utf-8") as f:
                    f.write("# FindYou Accountability Log\n\nA public log of daily hours spent coding, learning, and job hunting.\n\n| Date | Category | Duration | Description |\n| :--- | :--- | :--- | :--- |\n")
            
            date_str = datetime.now().strftime("%Y-%m-%d")
            
            def esc(val):
                if not val:
                    return ""
                return str(val).replace("|", "\\|").replace("\n", " ").strip()
                
            clean_category = esc(category)
            clean_description = esc(description)
            clean_duration = esc(duration)
            
            row = f"| {date_str} | {clean_category} | {clean_duration} | {clean_description} |\n"
            
            with open(time_log_path, "a", encoding="utf-8") as f:
                f.write(row)
                
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            response = {
                "status": "success",
                "message": "Activity logged successfully!"
            }
            self.wfile.write(json.dumps(response).encode("utf-8"))
            print(f"[{datetime.now().strftime('%H:%M:%S')}] Logged activity: {clean_category} - {clean_duration}")
            
        except Exception as e:
            print(f"[{datetime.now().strftime('%H:%M:%S')}] Error logging activity: {str(e)}")
            self.send_response(500)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            response = {"error": str(e)}
            self.wfile.write(json.dumps(response).encode("utf-8"))

    def handle_get_log_time(self):
        try:
            base_dir = os.path.dirname(os.path.abspath(__file__))
            time_log_path = os.path.join(base_dir, "time-log.md")
            
            logs = []
            if os.path.exists(time_log_path):
                with open(time_log_path, "r", encoding="utf-8") as f:
                    lines = f.readlines()
                
                # Parse markdown table lines
                for line in lines:
                    line = line.strip()
                    if not line.startswith("|"):
                        continue
                    
                    cols = [c.strip() for c in line.split("|")]
                    if len(cols) < 5:
                        continue
                    
                    date_val = cols[1]
                    cat_val = cols[2]
                    dur_val = cols[3]
                    desc_val = cols[4]
                    
                    if date_val.lower() == "date" or date_val.startswith(":---"):
                        continue
                    
                    logs.append({
                        "date": date_val,
                        "category": cat_val,
                        "duration": dur_val,
                        "description": desc_val
                    })
            
            # Return last 10 entries (reverse to show newest first)
            logs = logs[-10:]
            logs.reverse()
            
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(logs).encode("utf-8"))
            
        except Exception as e:
            print(f"[{datetime.now().strftime('%H:%M:%S')}] Error retrieving log: {str(e)}")
            self.send_response(500)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            response = {"error": str(e)}
            self.wfile.write(json.dumps(response).encode("utf-8"))

def run(port=8080):
    server_address = ("", port)
    httpd = http.server.HTTPServer(server_address, RequestHandler)
    print(f"[{datetime.now().strftime('%H:%M:%S')}] FindYou Server running on http://localhost:{port}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server.")
        httpd.server_close()

if __name__ == "__main__":
    port = 8080
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass
    run(port)
