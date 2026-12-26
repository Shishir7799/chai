"""Single-process launcher. No reload, worker pool or workspace DB fallback."""
import os

os.environ.setdefault("CHAI_REQUIRE_DB", "1")
os.environ.setdefault("CHAI_TZ", "Asia/Kolkata")

if __name__ == "__main__":
    os.chdir(os.path.dirname(__file__))
    import uvicorn
    # PORT is assigned by the artifact router; direct deployments default to 8000.
    uvicorn.run("gateway:app", host="0.0.0.0", port=int(os.getenv("PORT", "8000")),
                workers=1, access_log=False)
