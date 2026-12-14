# Spec Delta: technician-native-qa

## Purpose

Define the local iOS Simulator Maestro release gate and exploratory QA layer for the technician app, scoped to the `qa-sim-*` tenant only, with $0 EAS spend.

## ADDED Requirements

### Requirement: Full Maestro suite on Simulator (qa-sim tenant)

The project SHALL provide a Maestro suite that logs in as a `qa-sim-*` technician, exercises today’s route, en_route / start visit, gallery photo attach, chemicals, notes, checklists, day completion summary, settings, language switching, forgot-password screen reachability, and logout, and SHALL refuse to target the shared `qa-tech@` QA company or production customer tenants.

#### Scenario: One-command suite produces JUnit and screenshots
- **WHEN** an engineer runs the documented suite command (`npm run qa:ios` or equivalent) against a Simulator with a Development/Release sim build
- **THEN** Maestro exits with a JUnit report and screenshots under the configured output root, without printing passwords or service-role keys

#### Scenario: Gallery photo attach is required for the gate
- **WHEN** the suite completes a visit on Simulator
- **THEN** at least one gallery photo is attached and the photo count assertion passes; live camera capture is best effort and MUST NOT fail the gate if unavailable

#### Scenario: GPS / en_route path is exercised
- **WHEN** the suite opens a pending job with location permission granted and simulated coordinates set
- **THEN** On My Way (en_route) is exercised when the control is available, and Start Service proceeds

### Requirement: Local submit gate wrapper

A local wrapper SHALL block `eas submit` when the last Maestro suite result is missing or failed, and SHALL exit zero only when the last run passed. The wrapper MUST NOT submit to App Store Connect by itself.

#### Scenario: Missing or failed last run blocks submit
- **WHEN** the wrapper is invoked and the last Maestro marker is missing or records failure
- **THEN** the process exits non-zero and does not call `eas submit`

#### Scenario: Passed last run allows the person to proceed
- **WHEN** the wrapper is invoked and the last Maestro marker records success
- **THEN** the process exits zero so a person may run submit separately (or via the publish script’s submit step after the check)

### Requirement: Exploratory QA docs

The repo SHALL include an exploratory checklist for every technician-app screen with expected behavior and edge cases, plus a reusable exploratory prompt that reports bugs in a fixed format (title, steps, result, expected, screenshot path).

#### Scenario: Engineer or QA runner can follow the checklist
- **WHEN** someone opens `docs/qa/app-tecnico.md` and `docs/qa/exploratory-prompt.md`
- **THEN** they can drive a Simulator exploratory pass and file bugs in the fixed format without customer data

### Requirement: No paid EAS / no CI Maestro

Maestro SHALL NOT run in CI and SHALL NOT use paid EAS device clouds or Maestro EAS Workflows for this capability. Documentation SHALL state the Mac + Simulator as the official gate.

#### Scenario: Docs describe $0 local gate
- **WHEN** an engineer reads `docs/QA.md` native section
- **THEN** they see how to run the Maestro suite and exploratory layer locally, and that CI does not run Maestro
