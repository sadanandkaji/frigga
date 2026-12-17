# PulseWatch — Project Plan

## Problem
Freelancers and small teams host websites on VPS servers without any monitoring.
They usually find out a site is down only when a client complains.

## Solution
A MERN web app that checks websites at regular intervals, records response
times, automatically opens/closes incidents when a site goes down/recovers,
and shows uptime statistics on a dashboard.

## Core Features
1. User registration and login (JWT)
2. Add, edit, pause and delete monitors (URL + check interval)
3. Automatic background checks (status code, response time)
4. Automatic incident tracking (open on down, close on recovery, duration)
5. Uptime % (24h / 7d) and response-time chart
6. Input validation and clear error messages

## User Workflows
1. Register → Login → land on Dashboard
2. Add monitor → system starts checking it
3. Dashboard shows each monitor as Up / Down with uptime %
4. Open a monitor → see response-time chart and incident history
5. Pause / edit / delete a monitor

## Tech Stack
MongoDB, Express.js, React (Vite), Node.js, node-cron, axios, Recharts, Jest + Supertest

## Out of Scope (possible future work)
Email/Slack alerts, public status page, multi-region checks