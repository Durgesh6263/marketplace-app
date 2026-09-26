#!/usr/bin/env node

/**
 * Project Secret Scanner
 * Scans repository files and git staging area for exposed secrets,
 * private keys, credentials, and sensitive tokens.
 */

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// High-risk credential patterns
const SECRET_RULES = [
  {
    name: 'Private Key Block',
    pattern: /-----BEGIN\s+(?:RSA\s+|EC\s+|DSA\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/,
    severity: 'CRITICAL',
  },
  {
    name: 'Firebase Service Account JSON',
    pattern: /"type":\s*"service_account"[\s\S]*?"private_key":/,
    severity: 'CRITICAL',
  },
  {
    name: 'Razorpay Key ID',
    pattern: /rzp_(?:live|test)_[a-zA-Z0-9]{14,}/,
    severity: 'HIGH',
  },
  {
    name: 'Google / Firebase API Key',
    pattern: /AIza[0-9A-Za-z-_]{35}/,
    severity: 'HIGH',
  },
  {
    name: 'JWT / Supabase Service Role Key',
    pattern: /eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}/,
    severity: 'HIGH',
  },
  {
    name: 'AWS Access Key ID',
    pattern: /(?:A3T[A-Z0-9]|AKIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{16}/,
    severity: 'CRITICAL',
  },
  {
    name: 'GitHub Personal Access Token',
    pattern: /(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{36,255}|github_pat_[A-Za-z0-9_]{82}/,
    severity: 'CRITICAL',
  },
  {
    name: 'Database URI with Password',
    pattern: /(?:postgres|postgresql|mongodb\+srv|mongodb|mysql):\/\/[a-zA-Z0-9_]+:[^@\s"']+@[a-zA-Z0-9.-]+/,
    severity: 'CRITICAL',
  },
  {
    name: 'Generic Hardcoded Secret Assignment',
    pattern: /(?:secret_key|api_secret|client_secret|private_key|razorpay_secret|auth_token)\s*[:=]\s*["'][A-Za-z0-9_\-+=/]{16,}["']/i,
    severity: 'HIGH',
  },
];

// Files strictly forbidden from being committed or tracked
const FORBIDDEN_FILE_PATTERNS = [
  /^\.env(?:\..+)?$/, // any .env or .env.* except .env.example
  /serviceAccount.*\.json$/i,
  /.*\.pem$/,
  /.*\.key$/,
  /.*\.p12$/,
  /.*\.pfx$/,
];

// Files/directories ignored during scanning
const IGNORED_PATHS = [
  'node_modules',
  'dist',
  'dist-ssr',
  'build',
  '.git',
  '.vercel',
  'scratch',
  'package-lock.json',
  'bun.lockb',
  'skills-lock.json',
];

function isIgnored(relPath) {
  const normalized = relPath.replace(/\\/g, '/');
  return IGNORED_PATHS.some((ignored) => normalized === ignored || normalized.startsWith(ignored + '/'));
}

function redact(str) {
  if (!str || str.length <= 8) return '********';
  return str.substring(0, 4) + '...' + str.slice(-4);
}

function getTrackedAndStagedFiles() {
  const files = new Set();
  try {
    const tracked = execSync('git ls-files', { cwd: rootDir, encoding: 'utf8' }).trim().split('\n');
    tracked.forEach((f) => f && files.add(f.trim()));
  } catch (e) {
    // If not in a git repo, fall back
  }

  // Remove files that are staged for deletion
  try {
    const deletedStaged = execSync('git diff --name-only --cached --diff-filter=D', { cwd: rootDir, encoding: 'utf8' }).trim().split('\n');
    deletedStaged.forEach((f) => f && files.delete(f.trim()));
  } catch (e) {
    // Ignore error
  }

  // Add files that are newly staged (added or modified)
  try {
    const staged = execSync('git diff --name-only --cached --diff-filter=ACMR', { cwd: rootDir, encoding: 'utf8' }).trim().split('\n');
    staged.forEach((f) => f && files.add(f.trim()));
  } catch (e) {
    // Ignore error
  }

  return Array.from(files);
}

function runAudit() {
  console.log('====================================================');
  console.log('       PROJECT SECURITY SCAN — SECRET AUDITOR        ');
  console.log('====================================================\n');

  const files = getTrackedAndStagedFiles();
  const violations = [];

  for (const relPath of files) {
    if (isIgnored(relPath)) continue;

    const baseName = path.basename(relPath);

    // Rule: Never allow forbidden files (like .env, .env.local, serviceAccountKey.json)
    if (baseName !== '.env.example') {
      for (const pattern of FORBIDDEN_FILE_PATTERNS) {
        if (pattern.test(baseName)) {
          violations.push({
            file: relPath,
            line: 0,
            type: 'Forbidden Sensitive File Tracked in Git',
            severity: 'CRITICAL',
            snippet: `File "${relPath}" matches forbidden credential pattern: ${pattern}`,
          });
        }
      }
    }

    const fullPath = path.join(rootDir, relPath);
    if (!fs.existsSync(fullPath)) continue;

    let content = '';
    try {
      content = fs.readFileSync(fullPath, 'utf8');
    } catch {
      continue; // Binary file or cannot read
    }

    // Skip scanning .env.example for secret assignments since it only has placeholders
    if (baseName === '.env.example') {
      // But verify .env.example doesn't contain real values!
      const lines = content.split('\n');
      lines.forEach((line, index) => {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#')) {
          const parts = trimmed.split('=');
          const value = parts.slice(1).join('=').trim();
          if (value !== '' && value !== '""' && value !== "''") {
            violations.push({
              file: relPath,
              line: index + 1,
              type: '.env.example contains non-empty value',
              severity: 'CRITICAL',
              snippet: `Expected empty placeholder, got value: ${redact(value)}`,
            });
          }
        }
      });
      continue;
    }

    // Scan content with rules
    const lines = content.split('\n');
    lines.forEach((line, lineIndex) => {
      // Ignore documentation examples or mock comments if safely formatted
      const trimmed = line.trim();

      for (const rule of SECRET_RULES) {
        if (rule.pattern.test(trimmed)) {
          // Filter out safe environment variable reads
          if (trimmed.includes('process.env.') || trimmed.includes('import.meta.env.')) {
            // Check if fallback has actual secret
            const hasSecretFallback = /(?:\|\||\?\?)\s*["'][A-Za-z0-9_\-+/=]{10,}["']/.test(trimmed);
            if (!hasSecretFallback) continue;
          }

          // Filter out standard type definitions and imports
          if (/^(?:import|export\s+type|export\s+interface|type\s+|interface\s+)/.test(trimmed) && !rule.pattern.test(trimmed)) {
            continue;
          }

          const match = trimmed.match(rule.pattern);
          violations.push({
            file: relPath,
            line: lineIndex + 1,
            type: rule.name,
            severity: rule.severity,
            snippet: trimmed.length > 80 ? trimmed.substring(0, 77) + '...' : trimmed,
            matchedText: match ? redact(match[0]) : '',
          });
        }
      }
    });
  }

  if (violations.length > 0) {
    console.error('❌ HIGH-RISK SECRETS OR SENSITIVE FILES DETECTED!\n');
    violations.forEach((v, i) => {
      console.error(`[VIOLATION #${i + 1}] [${v.severity}] ${v.type}`);
      console.error(`  File: ${v.file}:${v.line}`);
      if (v.matchedText) console.error(`  Match: ${v.matchedText}`);
      console.error(`  Line Content: ${v.snippet}`);
      console.error('----------------------------------------------------');
    });
    console.error('\nSTOP: DO NOT COMMIT OR PUSH TO GITHUB UNTIL RESOLVED.\n');
    process.exit(1);
  } else {
    console.log('✅ NO HIGH-RISK SECRETS FOUND');
    console.log(`Scan completed across ${files.length} tracked files.`);
    console.log('The repository is clean of exposed credentials and safe for commit/push.\n');
    process.exit(0);
  }
}

runAudit();
