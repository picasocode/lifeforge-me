import os

# 🔎 Keywords to hunt
KEYWORDS = [
    "pocketbase",
    "PB_HOST",
    "PB_BINARY_PATH",
    "--http",
    "--httpAddr",
    "serve",
    "spawn(",
    "execa",
    "child_process",
    "Bun.spawn",
    "exec(",
    "ensurePocketBase",
    "startPocketBase",
]

# 🚫 Directories to ignore (noise & binaries)
IGNORE_DIRS = {
    "node_modules",
    ".git",
    ".bun",
    "dist",
    "build",
    "coverage",
    ".next",
    ".output",
    "pb_data",
    ".cache",
    "vendor",
}

# 📄 File types to scan
EXTENSIONS = (
    ".ts", ".js", ".tsx", ".jsx",
    ".py", ".sh", ".json", ".yaml", ".yml"
)

def scan_repo(root_dir="."):
    matches = 0

    for root, dirs, files in os.walk(root_dir):
        # prune ignored dirs
        dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]

        for file in files:
            if not file.endswith(EXTENSIONS):
                continue

            path = os.path.join(root, file)

            try:
                with open(path, "r", encoding="utf-8", errors="ignore") as f:
                    for lineno, line in enumerate(f, 1):
                        for kw in KEYWORDS:
                            if kw in line:
                                print(f"\n📄 {path}:{lineno}")
                                print(f"🔑 {kw}")
                                print(line.rstrip())
                                matches += 1
                                break
            except Exception:
                pass

    print(f"\n✅ Scan complete. Total matches: {matches}")

if __name__ == "__main__":
    scan_repo(".")
