# Tasks

## 1. Development builds

- [x] 1.1 Scope tagless versioning and release lookup bypass to fork nightlies.
- [x] 1.2 Package development artifacts without credentials, exclude publication and document usage.

## 2. Verification

- [x] 2.1 Exercise fork and strict paths, check workflow packaging and run distribution and spec checks.

## Evidence

All 71 Node and 109 Python distribution tests passed with Node 24 and JDK 21. The workflow packaging commands verified an existing debug APK and a copied Mac app after ad hoc signing, archiving and extraction. Actionlint 1.7.7 reported identical baseline diagnostics for aliases, queue and the Xcode label. An expanded copy with the queue removed and a recognized runner label passed. No hosted run or publication was performed.
