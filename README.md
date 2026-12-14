# GhostPaper — Secure Examination Management System

**Team NoName | VertechX 14.0 | 24-Hour Hackathon 2026**

## Overview

GhostPaper is a secure examination management prototype designed
to reduce question paper leakage, prevent unauthorized access,
and assist in identifying potential sources of leaked papers.

The system integrates automated question paper generation,
cryptographic protection, trustee-based authorization,
time-controlled release, and intelligent leak investigation.

## Problem Statement

Traditional examination systems face challenges such as:

- Question paper leakage before examinations.
- Unauthorized access to confidential examination materials.
- Dependence on centralized authorization.
- Difficulty tracing the source of leaked questions.
- Unreliable network connectivity at examination centres.

## Proposed Solution

GhostPaper combines cryptography, automated paper generation,
authenticated access control and text similarity analysis
within a unified examination management platform.

## Key Features

| Feature | Implementation |
|---|---|
| Question Bank | 3,000 synthetic questions |
| Paper Generation | 500 unique examination papers |
| Paper Size | 90 questions per generated paper |
| Encryption | AES-256-GCM |
| Secret Sharing | Shamir 3-of-5 threshold |
| Authentication | Password hashing and session tokens |
| Access Control | Administrator, Trustee and Centre roles |
| Timed Release | Server-enforced examination schedule |
| Leak Investigation | Question matching and source ranking |
| Audit Logging | Security and operational event records |
| Offline Authorization | 68-byte HMAC-SHA256 token |
| Payload Budget | Maximum 200 bytes |
| Database | SQLite |

## System Architecture

```mermaid
flowchart TD
    A[Question Bank - 3000 Questions] --> B[Paper Generation Engine]
    B --> C[500 Unique Examination Papers]
    C --> D[AES-256-GCM Encryption]
    D --> E[Encrypted Paper Storage]
    D --> F[Shamir Secret Sharing]
    F --> G[Five Trustee Shares]
    G --> H[Three Authenticated Approvals]
    H --> I[Server Time and Centre Verification]
    E --> I
    I --> J[Authorized Paper Decryption]
    J --> K[Assigned Examination Centre]
    I --> L[Offline Authorization Gateway]
    M[Leaked Questions] --> N[Leak Investigation Engine]
    A --> N
    C --> N
    N --> O[Potential Source Paper Report]
    D --> P[Security Audit Logs]
    H --> P
    I --> P
    N --> P
```

## User Roles

### Administrator

- Create and assign encrypted examination papers.
- Configure scheduled release times.
- Monitor trustee approval status.
- Investigate suspected question paper leaks.
- Review security audit logs.

### Trustee

- Authenticate using an assigned account.
- Review examination paper metadata.
- Submit individual paper release approvals.
- Prevent duplicate approvals.

### Examination Centre

- View assigned examination papers.
- Retrieve papers after the scheduled release time.
- Retrieve papers only after three authenticated approvals.
- Generate compact authorization tokens.
- Cache authorization metadata and verify it after reconnection.

## Technology Stack

### Frontend

- React
- TypeScript
- Vite
- Tailwind CSS
- Lucide React

### Backend

- Python
- Flask
- SQLite
- Cryptography
- PyCryptodome

### Leak Investigation

- NumPy
- Scikit-learn
- RapidFuzz
- Text similarity analysis

### Development Tools

- Visual Studio Code
- Git
- GitHub
- PowerShell

## Installation and Setup

### Prerequisites

- Python 3.13
- Node.js and npm
- Git

### 1. Clone the Repository

```bash
git clone -b integration https://github.com/subhashgowdaa/NoName-VertechX-14.git
cd NoName-VertechX-14
```

### 2. Configure the Python Environment

Windows PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### 3. Provision Demo Accounts

```powershell
.\.venv\Scripts\python.exe provision_users.py
```

Configure strong passwords when prompted.

Demo account identifiers:

- admin@ghostpaper.test
- trustee1@ghostpaper.test
- trustee2@ghostpaper.test
- trustee3@ghostpaper.test
- trustee4@ghostpaper.test
- trustee5@ghostpaper.test
- centre1@ghostpaper.test

Passwords are configured locally and are not distributed
with the repository.

### 4. Start the Backend

Terminal 1:

```powershell
.\.venv\Scripts\python.exe -m flask --app app run --port 5002
```

### 5. Start the Frontend

Terminal 2:

```powershell
cd frontend
npm.cmd install
npm.cmd run dev -- --strictPort
```

### 6. Open the Application

Frontend: http://localhost:3000

Backend: http://127.0.0.1:5002

## Demonstration Workflow

1. Sign in as administrator.
2. Select a generated examination paper.
3. Assign the paper to examination centre C001.
4. Configure the release time.
5. Sign in separately as three trustees and approve the paper.
6. Sign in as the assigned examination centre.
7. Retrieve the paper after the scheduled release time.
8. Generate and verify the compact authorization token.
9. Submit sample leaked questions through the administrator portal.
10. Review the investigation report and security audit logs.

## Security Mechanisms

- AES-256-GCM authenticated encryption.
- Shamir secret sharing with a three-of-five threshold.
- Encrypted persistent trustee share storage.
- Scrypt password hashing.
- Hashed authentication session tokens.
- Server-side role and centre verification.
- Server-enforced release time.
- Duplicate trustee approval prevention.
- HMAC-SHA256 authorization token verification.
- Security event logging.

Private keys and local database files are excluded from Git.

## Testing and Validation

The following checks passed during prototype development:

- Authentication and session revocation.
- Unauthorized role access rejection.
- Duplicate trustee approval rejection.
- Insufficient trustee approval rejection.
- Early examination paper release rejection.
- Wrong examination centre rejection.
- Successful authorized paper decryption.
- Persistent trustee shares across backend restarts.
- Modified authorization token rejection.
- Cross-paper authorization token rejection.
- Authorization payload within the 200-byte limit.
- TypeScript compilation and frontend production build.

## Leak Investigation

The investigation engine compares suspected leaked questions
against the question bank and generated paper assignments.

It supports:

- Exact question matching.
- Modified question matching.
- Potential source paper ranking.
- Mixed-source leak detection.
- Fabricated question detection.
- Confidence and evidence reporting.

Investigation results identify potential source papers,
not definitive individual responsibility.

## Current Limitations

GhostPaper is a hackathon prototype, not a production-ready
examination security platform.

- Offline authorization currently supports cached tokens and
  server verification after reconnection.
- Independent offline paper decryption is not implemented.
- Offline network behaviour is demonstrated through simulation.
- Offline authorization tokens do not yet expire.
- Trustee shares are centrally stored in encrypted form.
- Audit logs are not independently tamper-proof.
- Generated question-ID hashes do not authenticate question text.
- Investigation accuracy depends on the available question bank
  and the similarity of leaked questions.
- Testing uses synthetic examination data.
- Production deployment requires additional security hardening,
  HTTPS, rate limiting and independent security assessment.

## Future Enhancements

- Independent trustee-controlled key storage.
- Expiring and revocable authorization tokens.
- Secure offline delivery mechanisms.
- Tamper-evident audit logs.
- Advanced semantic leak investigation.
- Scalable production infrastructure.

## Team

**Team NoName**

VertechX 14.0 - 24-Hour Hackathon 2026

## Project Vision

To improve examination integrity through secure paper generation,
controlled distribution, authenticated authorization and
evidence-based leak investigation.

**GhostPaper — Protect the Paper. Preserve the Integrity.**
