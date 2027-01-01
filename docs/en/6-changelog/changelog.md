---
title: Changelog
slug: en/docs/changelog
---

Every release of Open Data Capture from 2.0.0 onward is recorded here. Each section is generated from the
commit history when the version changes, and becomes the body of the GitHub release. Releases before
2.0.0 are listed in the [release history](https://github.com/DouglasNeuroinformatics/OpenDataCapture/releases).

## 2.8.1

### Bug Fixes

- **api:** let only administrators assign instrument repositories to a group ([6a75dcf](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6a75dcf25333434112ea08fed7dc26f8b9addf56))

## 2.8.0

### Features

- **web:** open branding as a menu with the login page under it ([6379546](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6379546f8043a3acfa82c84c2c26291466dd5cd5))
- **web:** let an admin align the login branding panel's content vertically ([4c87435](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4c874351b73523af3accf0f84619e139c04d9352))
- respect the reduced-motion setting of the operating system ([6374724](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6374724378d6fe38f9ff4f0c9b4c70ac21612a8c))
- let administrators stop saving the names of subjects and delete those already saved ([e0a2311](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e0a231119a0842dcac7163c7ca95d6f1d2c266f2))
- **web:** add a tutorial for a group's email templates ([8f28009](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8f2800903e55647344c723e5e1083ee0286b6938))
- **web:** add a tutorial for managing a group ([6cac600](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6cac6006cafad0c9fc1b0b2e904a1174bf371b0e))
- **gateway:** confirm a saved submission on the instrument instead of in a toast ([28eca6f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/28eca6f8df6da5ecc79c63493afe4aa0b5ec9c2a))
- **gateway:** explain a completed or inactive assignment link in the patient's language ([e34b175](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e34b175c92162ab934030bc92b4efd200d47224f))
- **web:** walk each tutorial through previews of the screens it describes ([1e69143](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/1e6914387a066fee4e49448a67e901c8b7eceed5))
- **react-core:** pass a dynamic field only the answers listed in its deps ([35f0376](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/35f0376c917ee6a32b4f60461232a5ecbb57a2a9))
- **api:** move a password hash to the pepper at sign-in ([da1c8fe](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/da1c8fed302bdaa8483fc9565a2c7e0046fb9f3f))
- **api:** read an optional HASH_PEPPER for password hashes ([f44f439](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f44f43927aa1f234a37b4ae41fe47ec9c335c807))
- **web:** keep an account that cannot read groups out of the pages that read one ([823b34e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/823b34e3b08447362de433f19c766ea9f2f352aa))
- **web:** offer a tutorial per task from the account menu ([62da97b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/62da97b4d727cf97a757d49edd49fb33728d5f9b))
- **api:** record group creation and updates in the audit log ([f7ffae6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f7ffae6c9b611ea8cd76bcdcefdc6b359a32f24d))
- **api:** record instrument record updates and deletions in the audit log ([8af9bd0](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8af9bd0ae7a5f17a65f131bfa83f2131eb00fd2a))
- **api:** record subject deletion in the audit log ([2f23f7d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2f23f7dac1e0acb03778667bd50757037659c06b))
- **api:** record series creation and deletion in the audit log ([bdf10aa](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/bdf10aa7fd1d6efbeef086f03807736ab03c06c3))
- **api:** record assignment deletion in the audit log ([dd9eca6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/dd9eca6ad06f92697230cf1670f8e62af0795e3a))
- **api:** record user creation, updates and permission changes in the audit log ([d24aafd](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d24aafd3de80346b048f9be668ac9c64523c3d18))
- choose which identification methods an instance offers ([fa50010](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fa50010614a4ffc8b74406bd8b0ec62e5c389624))
- **web:** define the fields that identify subjects on the settings page ([910f1df](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/910f1df26e79bf725a16abaa8435c480fa587b56))
- identify subjects by the fields an administrator defines ([9ca7f4f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9ca7f4f2d2e36fa24e65a06b93a58cdb0fcd17a1))
- **api:** store an administrator's definition of fields that identify subjects ([846e5f9](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/846e5f96cad3fbbbb366700a09809ccb765dfd93))
- **subject-utils:** derive a subject id from custom identifying fields ([b8ff521](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b8ff52145f1ea726a63a69edae4e7f675cb0ddbb))
- **web:** split the settings page into tabs and fold the mail server into it ([4b86f97](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4b86f977b56725e4d26c3b2ef98dd0e63c6173ed))
- let a group require a form to be completed when a session starts ([5e1d6eb](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5e1d6eb36d42ae29d72e433bc987870f3fe3972d))
- **web:** record the time of day of a retrospective session ([bcd556d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/bcd556d7707d611877af37826bff160b201a78bd))

### Bug Fixes

- **web:** warn that instrument permissions can allow a user to execute code ([fde32ce](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fde32ce3f2283b22034bebe08983661b424ed5fe))
- **api:** refuse a new repository under a permission limited to a group ([a328b11](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a328b1171fd14812e1b61b3e2b37db630988f512))
- require a setup token to set up an instance ([b854a95](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b854a950c6465e524a212ea5e3e00fcc4093b608))
- refuse a new password longer than 128 characters ([8be4b94](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8be4b948197c5e771471f8ff35121756725b03f9))
- **gateway:** parse a request body only once the request's credential is checked ([9d98c02](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9d98c021a819ce3211f72bb348f522155d5cd1d3))
- allow a permission to create sessions or records in one group only there ([92be417](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/92be4172547215bc3989e7a55c25f10187ff3554))
- **api:** save a record only for the subject and group of a session the user may use ([3bde9a6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3bde9a6b204e71de5b782b9939e3f6b9c0502613))
- **api:** refuse a custom ID that belongs to a subject the user cannot see ([ad9515f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ad9515f29a7120b62f6f97abc271cc82bd6c7e6c))
- **web:** store a login panel text colour only when an admin picks one ([3acf891](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3acf89129633ad88065485c5f64cafeb167aa413))
- **web:** draw the branded login page in the app's own theme ([eb77680](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/eb77680d9b896ce5c453e3ba47b267f3000dc144))
- **api:** keep the answers to a remote assignment when the gateway's reply is lost ([fb6a266](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fb6a2665fd1b73fe3517becb57b4e704d7ad2286))
- submit the date typed into a form, not the one it replaces ([f19a4da](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f19a4da204edc80345fc90352b73b0368fd1c0ae))
- stop collecting answers through the link of an expired assignment ([bb65ccd](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/bb65ccd7809a38399c26b1b2d41178fa920dc6a2))
- refuse a subject ID derived from custom fields that have since changed ([650bcba](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/650bcba6ee2993ea144640caa58cc27103ed4dca))
- **api:** refuse to rename a group ([d4d56c8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d4d56c8ef8b779017f250acf87c17216ed8cf57c))
- **web:** ignore every control of a tutorial that has been closed ([fef2bee](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fef2beec4d2fb7ce33c309b771cfe6b55e9ed21b))
- **web:** start only one session at a time, so a slow one cannot replace a newer one ([3324fcb](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3324fcbd1cc4fbaff1ebd1967c97b9eff8778acf))
- **web:** never submit one subject's date of birth and sex with another's identifier ([6100bbf](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6100bbf7dd8a2a0a8e3bc85a9bd012b8e33f5740))
- **web:** open the instrument that was clicked while other cards are still leaving the list ([0256967](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/0256967d4753ce1104dbed9be8ecdb1b3a3b67ec))
- make the navigation, assignment rows and Add User usable from the keyboard ([e8ee998](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e8ee99864caad5c487f965c9fd2cb361ef08ae49))
- **web:** show the error of the upload attempt that Back returns to, not of the latest one ([e18822b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e18822b092f1e9466b1b14a7d5bece1d2248ceca))
- **web:** send an uploaded answer as written when a preprocessor changes the value it is given ([c396213](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c3962135fc1af2f899aedbd5ebf4b6c9e554b87a))
- **web:** keep the answers that an upload error quotes out of the address and browser history ([d7058b4](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d7058b4ad6c34f7ef16a80e4f86fad2924826293))
- **web:** refuse a CSV whose accented letters cannot be read ([deba2f1](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/deba2f1e1ed5b6f07ae74dd30a0b96f0486f369d))
- **web:** show the remaining errors of reading a CSV upload in Spanish ([e2166be](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e2166be549689c6d854d1d8315497bef16813d99))
- **web:** refuse CSV upload to an instrument with its own date or subjectID field ([3e8ed99](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3e8ed99605fba208e510de99a765a4d5cf8ff761))
- **web:** refuse a CSV row with a value past the last column ([dfeb49d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/dfeb49d9fc6eddbfccc144094320abe80fb57b72))
- **web:** refuse a CSV with a repeated column or a misplaced quotation mark ([300568e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/300568e2bba57ba2e089f8638b1ce32108afdcd2))
- refuse records and sessions dated in the future ([a94aa98](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a94aa983c0f5fb8862e4bbdd38db02ce3686e4c8))
- **web:** accept refined, transformed and preprocessed fields in CSV upload ([7fb4c77](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7fb4c77c72e8a671449f9e3838ff8c5abda76cc6))
- **web:** keep the values of a CSV column whose header has spaces around it ([49d2e03](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/49d2e0324743345e294792692b5af0c7e30e28d8))
- **web:** stop a CSV upload hanging on a short row, a failing check or an unreadable file ([c16ac99](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c16ac99bfbe6448f3f3356451ff48533253ae6a6))
- move keyboard focus into dialogs when they open, and back when they close ([abf7eb0](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/abf7eb0cf240516cf37ec14b039e0b8095eb1bf1))
- name icon-only buttons for screen readers, and announce when a copy succeeds ([a49e86c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a49e86ceddfcb8add6234aec186fcc61015752d0))
- **web:** keep the search and filters of the instrument list when the language changes ([c00782b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c00782bd7ac27db6c783d7c828326a1d84baddb2))
- **web:** recover from a connection problem when trying again ([62aa90c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/62aa90ca332a733d7a959a3a65432270d91efb5d))
- **web:** show a failed instrument preview in its dialog instead of replacing the page ([9394281](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/93942818704060bf6c4f5bc122c0c0b03e53f7aa))
- **web:** stop the instrument pages from looking empty while their list loads ([e4bc3bc](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e4bc3bca5dd2eb3650dafb2f77c911da6e9f6dc6))
- **web:** keep the instrument preview and unsaved group settings when the language changes ([d782f77](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d782f77c7a6a1bfdb92f8440aff4188016c02527))
- **api:** say that a group has changed when two people save it at the same moment ([1e4f1d7](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/1e4f1d7c709e2c61a8fbfaef67038e783cc05195))
- **web:** say that a workbook with only a header row has no data rows ([51ba9a0](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/51ba9a0a6d50af1cc0dbedd8b6fdfab620f9db8d))
- **web:** show the remaining English labels, upload errors and chart dates in the interface language ([2cfc752](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2cfc75267b42333e6c5a98e361cb722fd627508d))
- **playground:** open the same instrument each time a share link is loaded ([241d2d9](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/241d2d9589a893b1c9421e9239e6d73783d41b72))
- **web:** suggest only the custom IDs that Start Session can submit ([fcf02a9](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fcf02a99bad9c3190c398d0e04131118832df668))
- **react-core:** keep long instructions and their close button within the screen ([77f14e9](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/77f14e9eb44d85989717c73930d6acac724f6de7))
- **playground:** keep the instrument from a share link when another link is opened ([6c193ca](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6c193cae013ace69d0dfb722e6f636cfb8f3fe7d))
- **playground:** say when a share link is broken instead of ignoring it ([3b5ad29](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3b5ad293229fec0878285b96719b0bfc0327813f))
- **react-core:** show each of an instrument's instructions on its own line ([eeec0c4](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/eeec0c4ca552f77a513fb842f3ef5872154f47f2))
- accept a remote assignment's expiry in any time zone a browser reports, up to the year 9999 ([feb4faa](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/feb4faab69ddf52370277a29564acb652ead9d10))
- expire a remote assignment at the end of the chosen day in the local time zone, not in UTC ([2bc1872](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2bc187220e253bd90c50f3b4e699e238aba5c59c))
- **api:** accept file uploads on storage servers that verify checksums, such as RustFS 1.1.0 ([69eaf46](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/69eaf465d5093d42c2be758d6667664bccf7d587))
- **web:** show the whole login page in a language the instance offers ([8da8d71](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8da8d71bd72875911f7b26053ba4a29b1f8b2ab4))
- **web:** never continue in one group with a session started in another ([8b23abf](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8b23abf5c3d4442615edb5503cab57c2ca525391))
- **runtime-internal:** keep the static assets of instruments that open at the same time ([5956d38](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5956d38b1a948e78549120d95c3008812cdf70ce))
- **web:** stop a tutorial from acting once it is closed or while an identifier is being typed ([cbe7947](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/cbe79470b5742aac78b03fe5ef2e70251a5c001a))
- **api:** store an uploaded file once when a stored instrument has two file groups of one name ([831fb28](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/831fb286aad73b8faede992a12b8f5f74c9cde86))
- **gateway:** announce a refused submission and keep the language the patient picked ([cc1be22](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/cc1be224dce63e942bb32f9204bd1fa77d61440a))
- **gateway:** check the token of a submission against the assignment its answers are stored in ([31417ad](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/31417ade794ca5aad06245e212161823ca3a4abd))
- **api:** refuse one of two new groups created at the same moment with names that share subject IDs ([125ec66](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/125ec6669b770d5c3f710b70407b2374a30e9a1e))
- **playground:** report when the browser does not confirm that saved data was deleted ([4d5c1e4](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4d5c1e46527a1b905cbe9887783a3e173e030661))
- **serve-instrument:** keep serving when an instrument is deleted or a request fails ([f6db53b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f6db53b4c66091d671c09658c33cd9b0d3fbaa0d))
- **web:** let someone who belongs to no group sign in without an error ([5a41152](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5a41152cc21b94094d0ab6d7bf5c08e296b9e756))
- **web:** insert an email placeholder in the text on screen, not at the last caret position ([c40a385](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c40a38508d5627b7f3ad69e0a5330394ec10de5f))
- **web:** list file instruments on the Manage Group page ([264afe0](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/264afe052ee2bcf47d760dcd4ffc898a15679826))
- **web:** keep a group's saved settings after switching to another group and back ([f0996b4](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f0996b466c05d76b9fff08b1bf04482ce6cfe53f))
- **gateway:** refuse a submission that the assigned instrument could not be imported with ([b5bfa1a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b5bfa1a34a722d5a99cddb4a7dff949f7eb5bd30))
- **playground:** keep edits to a file whose name holds a percent sign or encoded characters ([b0be013](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b0be01358fd142ab4cb7999428456ad6808d8a4b))
- **runtime-internal:** serve static assets to a restored instrument and to the pages it opens ([dba9561](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/dba95617e510efd428b04c5737e36681edcf59b0))
- **schemas:** refuse a new file group named `prototype`, whose files a request leaves out ([fe481fc](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fe481fc10acae24b2ed59ecbc1578e93fd9b515d))
- **web:** retry a failed file upload with the same files, so a record matches its stored files ([0fa9b04](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/0fa9b041943d0511140773f234f69829de6d8c2f))
- **web:** keep login page inputs and preview in step with languages changed while editing ([51baee8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/51baee8c6a7efd2f5ac016ba6de387adcf018503))
- **instrument-bundler:** let instruments guard DOM access with typeof window ([c05b70f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c05b70f9c99302ca219b7daa2a44fe8b75d073de))
- **instrument-bundler:** build instruments whose path contains glob characters or backslashes ([952cad3](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/952cad34a36cd1a1c71ca9218d8ac5637d40a803))
- **api:** suggest only custom IDs entered with no group when a session is started with none ([cac82c8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/cac82c8effd0ee6af6ca589456cc59a7b7eababf))
- **api:** answer 404 when a record is deleted while its file upload is being completed ([4e1ea88](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4e1ea88a041e9f472a7b861a6bd02fdbc33539d0))
- **api:** leave out a trend that cannot be written as JSON, so it does not hide the others ([985439e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/985439e5da541203694db5d45256499c91e47e30))
- **web:** ask for a group on the Manage Group page instead of loading forever when none is selected ([70f704a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/70f704a75f8c92c8727c7a40debb255a2ac7d215))
- **web:** keep the tutorials closed while a session is being started ([caaf9d4](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/caaf9d4cecb25425bf9ae19fbc51d8fc8bdd3ff7))
- **web:** keep what has been entered on a page when a tablet is rotated ([ac9f90b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ac9f90b3bf2890f9e8b6646029f4782b5a7b0950))
- **web:** clear the session details when the group is switched ([c9a2cb7](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c9a2cb7362f80dfe49b4f70c14c2331221b04371))
- **web:** keep the tutorials apart from real subjects on the start session page ([56a1246](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/56a124630f5854ecb9c9db073daa4a7a757cac89))
- **web:** open the start session form on the group's defaults after a session ends ([4b9df6c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4b9df6c83075aadd65a8240aec74a59e175f543e))
- **web:** bring back the start session form when going back in a tutorial ([996dd6c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/996dd6cad0b0f5e8d22e04a1aa8d3ce36c242825))
- **web:** keep a tutorial card clear of the element it describes ([94cd102](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/94cd1028ecc36df0f544d96cc60bd65535255413))
- **playground:** support touch dragging in the Breakout example ([88459e5](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/88459e5345313bdc171a1050d079dca99b6e5497))
- **instrument-library:** let a finger or pen move the Breakout Task paddle ([9e65a0b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9e65a0b80cb934db742c8487d528568e9890a30c))
- **playground:** save every file that Rename Symbol changes, not only the one on screen ([5630ac0](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5630ac052a53d6020b02a2a2d4930219a25d00b6))
- **gateway:** confirm a saved item in a series that shows no screen between items ([2316ea3](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2316ea339d2a3adb1ff122afa11eedb982628b17))
- **web:** stop showing the records of one subject under the heading of another ([c96cf16](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c96cf162e34dbb406fa1d431676e87d8bc63a812))
- **web:** never match a row of a bulk assignment file to another subject's ID ([fe64175](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fe641754fffe3293427d4b19b47d88226a9c4a7a))
- **api:** log why an operation failed, without the gateway key or the data a check refused ([63a8e13](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/63a8e139b13fa2410c010d96812ddd6214b731db))
- **playground:** name the icon buttons for screen readers and let tabs be closed from the keyboard ([037bdc6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/037bdc654a259e01afee00953e74fa48310f5d7e))
- **playground:** translate the instrument list and other remaining English text into French ([01a0313](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/01a0313013bdfb1da1f7f4b998a6653ec081f0f4))
- **playground:** refuse to upload type errors even when no file is open ([9ae81a6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9ae81a6d8fb66df06644cf98ffb4e526ebbe8095))
- **playground:** upload the code that is in the editor, not the preview's last build ([922547c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/922547cb1ddd7f13bb9113c444889cf8a3c845b6))
- **playground:** keep dropped data from coming back, and ask before dropping it ([d45d01e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d45d01e4de349f58a86587fac80015719fc52393))
- **playground:** show the current content of a file whose name was used before ([e3f1bbd](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e3f1bbdac9f952e9e9f1b4dcb95d51beeda2ecc0))
- **schemas:** refuse a new file group named after a built-in property, which the app cannot display ([ce88e0b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ce88e0b7be8f604542b58b63cdf480db2bbca137))
- **api:** refuse an uploaded file whose location no upload url was issued for ([ebd6780](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ebd6780f48d5123a1a9e4f4d15277f54ba059ef2))
- **react-core:** save exactly the files shown on screen when a file instrument is submitted ([d0ccdbe](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d0ccdbe47fd990364a30dd1024b38455fc616643))
- **web:** open subjects and records whose id contains a slash, hash, question mark or percent sign ([20f85b5](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/20f85b5c462473281410c4781c45a442a0ebde0d))
- **gateway:** run the server as an unprivileged user ([bca6655](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/bca6655d8694b36b26074b7f71c599f44738760c))
- **schemas:** show an instrument's records when a measure has no value, such as a score of 0 of 0 ([6633c2a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6633c2a0d69f5e7038675fce1c74fbc480c5070d))
- **gateway:** offer the verification challenge again as soon as verification fails ([4a54d6f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4a54d6fd3da7943b9ec4182de9f4642429ad4c36))
- **web:** keep data hub downloads disabled until the selected instrument has loaded ([44a1cce](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/44a1cce772b2425c48cbd3b8a842dfedc7ce560a))
- **web:** translate the instrument on record, graph and upload pages when the language changes ([1fb0e90](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/1fb0e907615ce8a2be946954df5216f0e71b62a4))
- **api:** store the files of an upload once when the request to complete it is repeated ([211f97a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/211f97a6dd36074e36e49af185b664017d12943f))
- **web:** finish the same record when a failed file upload is submitted again ([df4fd5e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/df4fd5eb255939536b97a7575aa1f7c794770e8b))
- **api:** refuse a new group whose name would mix its custom subject IDs with another group's ([2c480ca](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2c480ca9d6db7178e9fef9a789142aa20cf71053))
- **runtime-internal:** show and export the subject ID when the group name contains a dollar sign ([3a723e7](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3a723e736937df3cafed584b1d0e6335a7f8d28d))
- **api:** leave no new subject behind when a computed measure fails during an upload ([f2051d2](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f2051d2b366ab16cf58a3e9fd6d3847e3447b013))
- **api:** show the trend of each measure that has enough values when another measure has too few ([bab4975](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/bab497579a32ee1f4d5e975b0af629dbc500ba04))
- **runtime-internal:** show an error when a browser cannot prepare an instrument's static assets ([3f94f29](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3f94f29c2252d07cd6e1e69536047ac461d17091))
- **web:** keep what was entered for a session when it could not be started ([e57ba36](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e57ba36833940283270068a73fddd50261b9d18f))
- **react-core:** stop a form from being submitted again while its answers are being saved ([63ce590](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/63ce5908aba7248011c915f138fa120009f20c72))
- **react-core:** keep selected files when a later drop is refused, and add a way to remove them ([340cf52](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/340cf5260eb5551f335453646fa4e9de500721cd))
- **schemas:** allow an optional file group and refuse new file instruments that cannot be completed ([6ddbfc2](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6ddbfc278bc0a4bd4cbb762e8a0ae399dff87847))
- **api:** complete a file upload that leaves out an optional file group instead of answering 500 ([32a418f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/32a418f34f1ae3cd392be6a59f9414f3397b3fb8))
- **react-core:** keep the answers in a form with a reset button when they could not be saved ([ae8ecf6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ae8ecf631b98009f139e5dae578f4875b0e8fe3a))
- **web:** read an identifier that an Excel column formats as a date as the identifier ([9d61597](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9d6159749dfd254216ddac38519d93f578feb151))
- **web:** label the data hub filters and the group instrument and repository checkboxes ([2f7c09d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2f7c09dd401172edd5f8507475fecfad6aee1720))
- **web:** name the collected filter windows as past periods and fix them at month end ([300866f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/300866f2044c053b3166706b93f2ebe066fdcde5))
- **api:** keep a remote assignment outstanding when its submission is missing a field ([e1a7775](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e1a7775b2bea1eab529f7f1dc491194c70561e9c))
- **api:** build the database indexes during setup, not only at the next restart ([ef71505](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ef71505eb44481b23c58e95724e6580ee7f3784d))
- **web:** forget the remote assignments selected for deletion when the group changes ([9293242](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9293242e86822557b1ead4c39746921204352c65))
- **gateway:** let a patient submit after the gateway restarts without verifying again ([af5f49e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/af5f49ee11873b6cb2e4254da7fc7bf3cffb394d))
- **gateway:** show every label of the verification step in the page's language ([3c86e9f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3c86e9fbda305a095c288b6e88581c6d4f805b8f))
- **gateway:** keep each series answer with its own item when it is submitted twice ([91f20b2](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/91f20b2aad6b882af261a44531b91a409ae66f71))
- **api:** leave a record whose file upload never finished out of the record counts ([108030c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/108030c11bd35c68e3015e3e75710143b2cad14e))
- **react-core:** leave the link of a remote assignment out of the error report ([476a614](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/476a614f83a4bc3a99a2790d27149680b4988e30))
- **web:** count every change to the uploaded login page logo as an unsaved edit ([774eedb](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/774eedbf00942bfe75a4fb38f9f3a48ca20e3e67))
- **outreach:** return focus to the mobile menu button in Safari once the menu closes ([f10939c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f10939cbc6c0de185369ce76d29a0a200f1f51da))
- **runtime-internal:** keep static assets available after the browser stops the service worker ([c1b0433](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c1b043373688879011fa017b313d02a68e26134f))
- **web:** confirm before cancelling a remote assignment ([52b3f9c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/52b3f9cea1c511d95239001c4fabb8304b59f7bd))
- **web:** report the remote assignments a bulk delete could not remove ([98ad50b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/98ad50ba1f849de3a4511a0ff435c120429bd948))
- let an administrator write login page branding in Spanish ([b214996](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b2149965614eb86cf94aa541c2c199e4c0bdf749))
- **web:** read an Excel date of birth as the same day in every time zone ([3158862](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3158862ad80cc2de811d2d2f692c6161f7192192))
- **web:** keep the login page editor open when a save fails and check the image URL first ([381fc1c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/381fc1c6ebbb90cc9d240b83e24ef64ef6420fe2))
- **api:** replace an array field when an instrument record update supplies one ([4ee256d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4ee256d3718623b71c549e234797c18402e19e4b))
- **api:** let an instrument record with a date or set field be updated ([9b85704](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9b857044429b12dc1d021269941c5f68d7abd0b8))
- **outreach:** take the closed mobile menu out of the tab order and name icon buttons ([a32bd35](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a32bd351b35bb45da697e54a746a049b258dc27d))
- **playground:** stop requesting an analytics script that is not there ([8c2db74](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8c2db742eb5671b816a3d8fe8310153014319700))
- **outreach:** stop requesting an analytics script that never loads ([13181de](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/13181def964aae5332e98c18ad4f6736e7d997bf))
- **api:** take as long to refuse an unknown username as a wrong password ([b8b0df4](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b8b0df4cc9ae353a1a99024d8f31e79bdf818f5c))
- **react-core:** leave the access token and request body out of the error report ([5e9e95c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5e9e95ce6fc426391ed3ad5262296525bc72435a))
- **runtime-internal:** release an interactive instrument from memory once it closes ([a1abab4](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a1abab4d72b4fbf0128ed9367cfac0b2c3f716c0))
- **web:** keep every change made in quick succession in the application settings ([98f5e48](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/98f5e4834de0b0763b3c8945dbfc3dc49643823f))
- **web:** export every item of a list answer in the Long downloads ([b7b5347](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b7b53476b733289023262f11461323089e0884eb))
- **web:** preserve assignment expiry dates and apply the instance time zone consistently ([326f947](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/326f9471cad1c22a46a09c415ec06b61921b461e))
- **web:** preserve collection timestamps and let admins choose the display time zone ([5ef91ad](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5ef91ad0ad120da6e952e6070a59bce98058075a))
- **web:** light the fields a tutorial points at and keep a drawn screen on screen ([822ac4f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/822ac4fde4411a23c8b8ec1c7c1241891bf719c3))
- **web:** keep a tutorial to the group's own data and to drawn screens ([cf1ed8b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/cf1ed8b606b3dfdeb3723af494447bac64054673))
- **playground:** keep the page usable after a file is deleted or renamed from its menu ([08e5d51](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/08e5d513c5606bd46d69368050c7af179aad420f))
- **runtime-core:** accept a record array field whose render takes no parameters without as const ([df82498](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/df824989ab06a7e827876ed016f27e6f15cde33e))
- **runtime-core:** make specific instruments assignable to FormInstrument and InteractiveInstrument ([4f20286](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4f202864184b2d634eaed447e3a758b269fbca57))
- **web:** stop Enter in a search box from reloading the app and signing the user out ([d6267e8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d6267e8721a22f616bebd808e0032858fd8fb1bb))
- **playground:** save exactly the files in the editor ([fc26faf](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fc26faf4f10b03dc45dbf34f4e841d25c34aa6d8))
- **playground:** keep a file's tab and edits when it is renamed ([4cfa525](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4cfa525385bb2bffa795e5aaaca4d2002f5447de))
- **playground:** open the selected instrument's own files after a reload ([7e9462c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7e9462c6573d8f136a6069555f1f0e6cace09ba9))
- **react-core:** give a series' terminate rule the real dates and sets in an item's answers ([eff951c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/eff951c69e72311703435dc8f8f8b78c7108cfc5))
- **react-core:** save interactive results that hold NaN or undefined values ([9c83609](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9c8360969d5dea6cd5e0c7acda6ef1420b0153d7))
- **react-core:** save an instrument's answers once when it is submitted twice ([d2f2b52](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d2f2b52e75ecd95bc0b26590cfc59626c360e6f0))
- **playground:** serve /config.json from the image and load the new version after an upgrade ([c49a30b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c49a30b14244545c5859d86b68c15b1f340cf53a))
- **web:** load the new version after an upgrade instead of a blank page ([b234a58](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b234a58560a76f1e215465b074ea0b83ae93fbf4))
- **web:** ask for the numeric keypad on integer inputs ([7ad8d25](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7ad8d254a41e39aee3b1593281fa53a6314aebc9))
- **api:** carry only each group's id, name, settings and type in the access token ([f0ebdd1](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f0ebdd1cc43fce0803313d682627d24640eca88d))
- **web:** name the unknown key when a RECORD_ARRAY upload is rejected ([015e798](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/015e798a31e78eab3449ac456c4cd17e2e6667d8))
- **api:** name only the fields a group update writes in its entry ([2bbe4ea](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2bbe4ea74830adc96112a81875b9e7eedc8c627f))
- **api:** leave a group's member lists out of its update entry ([cc01589](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/cc015893d4f007dec35fb2ac50348063af326858))
- **web:** drop audit log filters the URL names but nothing writes ([9040a13](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9040a132129e042731f634d9efadec6aac3eb12d))
- **api:** count a subject's deleted records inside the delete ([e3a5b3d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e3a5b3d787997d8977532550f1b146838aa7c9f6))
- **api:** keep record data order and updatedAt significant in the audit diff ([4e1269d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4e1269d99c0011b9e8cbdfeb74e2707389a3656f))
- **web:** offer only the audit log filters something writes ([294d061](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/294d0615fb62bb6683fc1a9d21e6d2ad5c2dc909))
- **web:** order the data hub instruments listing by title ([0b4a656](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/0b4a656a8ad9268b1d465bc44d35ca48d7181090))
- **web:** order the data hub instrument dropdown by title ([6041cde](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6041cdef5bb65cb7f24bcaf956e7213a56451138))
- **api:** do not recreate a force-deleted subject when importing a remote assignment ([7cd9432](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7cd9432cb1a8f70f2703f797c7ccad025da4ecdf))
- **web:** hide the remote assignments settings on an instance without the gateway ([319c050](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/319c050f1589410947d60db6cfad9bb54270053e))
- **web:** stop CSV upload scoping a name hash to the group ([f37fbd1](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f37fbd16e9706cff2a40c01386c90698433e493a))
- **web:** say what the name hash really ignores in the name help text ([416118f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/416118fa7e9a68ea0431b588044e572d0e983140))
- **api:** export when each record and session was collected, with the time of day ([2850279](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/28502798773d3a50314b16d23904fa17e38ff86a))
- **web:** date an in-person session when it is submitted, not when the page loaded ([848e540](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/848e54019d35911e281128fb42cae20c79c1480b))
- set ./rustfs/data ownership before starting rustfs ([fb4a8c7](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fb4a8c7df4e34c03044d3a93991093c753961df9))

### Performance

- **web:** load the instrument list once when a page of the data hub opens ([9e9083d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9e9083d66f3991716113b88e85f754842774de50))
- **playground:** stop rewriting the built-in examples to the browser database on every keystroke ([8b9ae0c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8b9ae0cc65de964c817519cc57c906d33eb4b7fc))
- **playground:** build the share link only when the Share popover opens ([3db0425](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3db042589e17d8a0d2efadd283f134b9f5f4434a))
- **web:** count the dashboard's records in the database instead of downloading them ([8fba4ed](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8fba4ed504caebfdaedb55335efa1f083496d33e))
- **api:** compute group trends without loading the instrument once for every record ([5737d6a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5737d6a7da0495fc5e80c8410443e5597e1b4e94))
- **gateway:** compress assignment pages and api responses ([d74f2d5](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d74f2d5aaa79d7f6dc6186295bfccd58dca7b374))

## 2.7.2

### Bug Fixes

- **api:** match a typed username literally when ignoring its case ([9cdb526](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9cdb526fec3d34a16a9ea1ed11e65f39e4a97282))
- **web:** follow the theme in the mobile drawer's switcher and user menu ([d15aeb1](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d15aeb1f43844d66f8402fc7835264bd6bccff6c))
- **web:** scroll the section tabs sideways instead of clipping them ([145cc52](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/145cc52afbcb8772006f1a01b31eabcb7d7d63b7))
- **web:** stack the application settings in one column on a phone ([2e7fe22](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2e7fe227e441cb266361fdc1bf9b656da5bda15c))
- **web:** fit the dashboard to a phone and level its chart cards ([6775c86](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6775c86e123cf2ae88119fa2b7411170718ca406))
- **web:** drop the rule that ended Manage User's account card ([ccaf412](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ccaf41257ac724bd82997dc3ebac1a307d61004b))
- **web:** link back to the list from the add pages ([1930734](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/1930734f5515ab991941f01b54e6c8b63f01fc58))
- **web:** set the users table's groups in the size of its other cells ([b6f1672](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b6f16728198807de52885c31e32fd71084d095fa))
- **web:** cap the tag filter menu and fit it to its tags ([84af337](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/84af337c7cce3ece32d6ab28f13dac7ae2621c44))
- **web:** say when no instrument matches the search ([cef7588](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/cef75880f4ada15d3cc96da41a993356cd9cf5a1))
- **web:** show the session in progress in the mobile drawer ([0c99c0b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/0c99c0bdbc71c3032564957cc2e6d0889209a3f7))
- **web:** keep a selected row's pinned cells opaque ([ad799b7](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ad799b7a802aa68ace5b5e69e1ca8cb2c8a6f31a))
- **web:** keep permission rule selects readable on phones ([719d263](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/719d263e6989d6f186ee6234090dc709f7887d09))
- **web:** keep the tutorial card inside the viewport ([6f194c2](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6f194c2cbb1475a6aa50b4738d351431bfd33c07))
- **web:** keep the line graph tooltip inside the chart on phones ([cac8345](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/cac83451ce28f643d25f3dbaee70e93a2e3654de))
- **web:** title the y axis of the Over Time chart ([2c46d50](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2c46d50eaf1ad3adfa68a3180b5fd133602a8f70))
- **web:** keep the upload error inside the page layout ([fc4bf30](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fc4bf305c389e6e625297ed03d0594e74ee3f354))
- **web:** list uploadable instruments in the shared table ([3d0bca9](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3d0bca9484919b597d5e6592b5cf7ba38d5222f2))
- **web:** keep Manage Group rows readable on narrow screens ([0331ae2](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/0331ae24e61a7ea1b971bea1fe1334071d091f65))
- **web:** show table dates in the interface language ([24f5be2](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/24f5be291ad874697496b353107af6c27460aefc))
- **web:** fit table columns to the width the table has ([f50763e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f50763e543429c961aafe96e258be6acbd503f17))
- **gateway:** translate verification and error notifications ([f728b9c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f728b9c3fa834f317d2c59dfc4b7553dd5530af3))
- **react-core:** make instrument and upload copy consistent and professional ([f25fcd3](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f25fcd3e974e4d071d68910c690bd5a2ea0fd501))
- **web:** make interface copy consistent and professional ([a09c829](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a09c829012fac34e887b15ff6fb22072d97b0f3c))
- **web:** let demo group names wrap so the login column fits on phones ([87908ae](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/87908ae54895ac4e09ccf4fa1afe227d36b5c9a5))
- **web:** wrap long links and author lists inside instrument cards ([a101a66](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a101a667fad3aeb7f3acb656295e73c810a3349e))
- **web:** let instrument graph selects fit or ellipsize their value ([5d6029b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5d6029bcc6f79d5ab302590aa9244d8f4f89aa78))
- **web:** make completed wizard step check marks legible in dark mode ([022d71f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/022d71fbce5b2eea058c02dea33183a5eae130cb))
- **web:** keep sidebar icons from shrinking beside long labels ([27afefa](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/27afefaf1769989ee702381c10dce3eb45b21b64))
- warn before an upload stores rows its group already holds ([0dd548a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/0dd548a221181ddd875281fd8667992128f71f79))
- keep users signed in while they work, and their work when a sign-in ends ([6f22ee5](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6f22ee5ca53b7ce83f0ad6c349ee9b28cf9c40ba))
- **react-core:** stop interpreting an empty bundle after the last series item ([0f24770](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/0f24770fec4626939cf6306c16c83bf8a5ea0cba))
- **react-core:** keep the page still when the instrument frame takes focus ([451e9c8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/451e9c85688d461f1c60258c85e25ce955e33949))
- **react-core:** focus the iframe so fullscreen instruments take key presses ([283ec09](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/283ec0935d4f08a6e0978501ffb3810d533acc7d))
- bump app runtime dependencies for security advisories ([b6b1dae](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b6b1daeb7b4e0dca131428a8dbe86cb52b1b657a))

## 2.7.1

### Bug Fixes

- **react-core:** apply interactive instrument options in series ([d5149a9](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d5149a9ca592a8547fd32d2d501f4128ba7f9272))

## 2.7.0

### Features

- **web:** leave a remote assignment's language to the subject's browser by default ([b8b185e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b8b185e86ae2184f096470b95fe69655c1ec4834))
- **gateway:** open a link with no language in the language the browser asks for ([4b26ea2](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4b26ea283e69e68c6a7e654f373dff6a1dc97748))
- choose the language when administering or assigning an instrument ([84656b6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/84656b68a494a59a39bb9371c8ffac605116e25e))
- **api:** let a deployment turn off the password breach check ([5f68ecb](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5f68ecb5f037e7fb935707607f7acd78f7e90736))
- **web:** show each user's groups in the admin users list ([5d130eb](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5d130ebf157efdae80dc22666d04df626044da74))
- **outreach:** publish the blog in French ([e58753d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e58753d4668e867b04316a79495d690a3291df87))
- archive groups instead of deleting them ([7870a45](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7870a45ac2795c9d9acd712418307af67ea7122b))
- support date-time date fields and exclusive set options in form instruments ([2a7f6ce](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2a7f6ce69ba42cb826d40875c680ef4458d5d4cb))

### Bug Fixes

- **react-core:** hold a locked interactive instrument in its language ([b9d7f05](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b9d7f0530bb2f4c2fafc3dc5c9ad6880c8b12950))
- **react-core:** skip an interactive instrument's language screen when its host chose one ([e0ea345](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e0ea3458f55c119263f8068e024ac76319e0d4bb))
- **web:** keep the group switcher in the navigation menu ([4d2068e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4d2068eed75abd9f06f26139136e84f788d81491))
- **gateway:** read a quality the client spells with a capital Q ([c20f29e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c20f29ef96d225a544bb2294471ff56c62b7422a))
- **web:** ask about a language mismatch only where the sender can resolve it ([476d71e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/476d71e1b9eb5250a8f6915f2a5d9c839231fdac))
- **web:** start an assignment's email in the language its link opens in ([cc63a81](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/cc63a81366e3f5b6bf25066deb2858ff6bb2deef))
- **gateway:** open a link pinned to an inactive language in one the reader asks for ([9594ed9](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9594ed94875a182b9b7f92bf98e0cbc5861c1c72))
- **release-info:** build for production without RELEASE_VERSION ([ac55d34](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ac55d34499623b6a4f55fdf2cecc224a04598d2b))
- **web:** return a list to the page and sort it was left on ([f9c95d3](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f9c95d363c58cb2d79030635776b14e0992198fb))
- report what a repository sync actually did ([8adf22b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8adf22b0ba3d0cce85513d9399a71069bebdee04))
- **outreach:** translate the remaining English-only strings ([eb33c95](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/eb33c953eb1e27dd6be88672ff3514b49589dfdd))
- **web:** return the audit log pagination to the first page when the sort changes ([ad2795f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ad2795fc8e06cee2d3537039e2ddaa3c6d054f04))
- **web:** close the archive confirmation a closing sheet ignores ([8280aeb](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8280aeb7558e4f0e0dc014d414b51f319ad7d95d))
- **web:** deselect a group an admin archives while it is selected ([301a741](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/301a7418809732753b7d343b5f6c3de5874b9986))
- **web:** sort the groups table by status ([f0b2e02](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f0b2e02fb0c635a459438070c2bb08eab7e39f2f))
- throttle each client on its own address behind the bundled Caddy ([fe7142d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fe7142dc1bb5fff4a92cd35d3cc3af8cb782956e))
- **api:** record when a remote assignment was completed ([d28ff67](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d28ff67e61614bceba1a829d2381623f5590690f))
- **api:** link the records a remote assignment produces to that assignment ([a4f3239](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a4f3239091d2b4b3f9f8e64b374760474925a961))
- **api:** enable storage for the e2e api whatever .env says ([2bc6feb](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2bc6feb45d2eb73be23ab29a5c995cdab3767732))

### Performance

- build api and gateway runtime images on node:24-slim ([47bed5c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/47bed5cbf79614a653b08a3a8825b04c06bbb5c6))
- compress api responses in the bundled Caddy ([c715c2c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c715c2cbcc12f5dfe6f4dfc9f4475b2febe07d5d))

## 2.6.0

### Features

- track the current major release in a generated .env ([7dea632](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7dea6325056b2c4d3a35fe8ce0add264d5c3c5c0))
- choose the time window of each dashboard chart ([4354576](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/435457677fe26acf99191efc5b0b60a96356993b))
- **web:** search and sort every dashboard dialog as a plain-text table ([8124e2e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8124e2e4c416e07613ddb0a18b1b988e00dc9715))
- **web:** search and sort the dashboard records dialog ([8fd2d6a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8fd2d6aa6e52b390bbdfe1c32568c0b8c3bbf9f4))
- match usernames case-insensitively ([045f29e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/045f29ea3200f6fa733fa5febfa740171f5ab459))
- **web:** make every table column sortable ([0148fe6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/0148fe6bc1d4bbf8625e8321530599152b583a9c))
- **api:** order audit and sync logs by any column ([98ef1c6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/98ef1c6bae32fd4170b6432a448bac518fb94cb8))
- **web:** group every admin link under the Admin Panel ([e85f323](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e85f323b95902c6f7327181fc85c83b9bff8ddb4))
- redirect the subject to a configured URL after a remote assignment is completed ([d838ed8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d838ed87c950aa78bd0333f55c49f9d11f5e3478))
- **react-core:** show a progress bar while a series is administered ([2d73c31](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2d73c3117c4ea92ceaaf53f98c4747d58a2fff0d))
- **web:** manage permission sets and assign them to users ([2df4f89](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2df4f89b93fac71fea8ebe7855914f3f5da51919))
- **api:** add permission sets ([69c7ae3](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/69c7ae30d2d5377073cebc000ea2e28d16fadf9b))
- add an instance-wide table color mode and tag more table columns ([0444a7d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/0444a7d3a0c920d7caf1819ee548f9aec94e615c))
- **web:** show status in tables as colour tags instead of tinted text ([834ad1b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/834ad1beb51e018d7b05749c924cb4b2972d190f))
- **web:** show instrument repositories and their activity log on separate tabs ([37a0ab8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/37a0ab8b5c16445358013633c6617e9bb7c73eed))
- let administrators clear the instrument repository sync history ([324669a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/324669aac2f4b935a0fd788dda0df3395279d6fd))
- record instrument repository syncs and the instruments that fail them ([c3c5dd3](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c3c5dd3849c0fd6380a559dd0e226890050ebd40))
- **web:** send bulk remote assignment links by email ([af79f2e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/af79f2e336faa44b5de322cfd0ac928c76bdbb9a))
- **api:** carry every link for a subject in one assignment email ([b0d1542](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b0d15420d5511481d7654a35415a03fe97333782))
- **schemas:** add a bulk assignment email contract ([d020491](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d0204918a4e1686a64fb2ae77152145cff5788a2))
- **react-core:** summarize form validation errors under the submit button ([7a31537](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7a31537723766ae3322ee1c1fcc7265a18d49ce0))
- add limit to date of birth to today ([bcb18a8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/bcb18a880ddbcc68e45b03caf91fe4d4a431748e))
- **web:** improve datahub filters, navigation, and chart exports ([f6d3f82](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f6d3f8295da19b7cca8e9bcf82d5fdfc1a94acfc))
- add the instrument hub and record provenance ([17df2ce](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/17df2ce6d61e75d7079af1628b8373bb8e2a67ec))
- **web:** move the datahub behind a subject hub ([d4bf375](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d4bf375592ace282ca8d2c234cf854ca5eb4048f))
- **api:** summarize instrument records by subject ([66c193b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/66c193b4d07788a2b8e7637db36736c62ddeafbf))
- **web:** warn before leaving an instrument whose responses are unsaved ([82ed5d4](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/82ed5d400b2f7b9914022d5ed47b7029389bfeb8))
- add an admin instruments page, and let administrators archive series ([d7147b0](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d7147b071f90bd0cf80a8ebe36506ddc1151439d))
- **api:** document request bodies in the API reference ([6cc330e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6cc330ebf70213190315af22ff8b2b59eb5dbd7c))
- **web:** save a user's account and permissions with one button ([6c80efc](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6c80efc99f0f746b0394e16d2681079dc2bb65fa))
- record archiving as an archivedAt date, separate from disabled ([dfa4b3a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/dfa4b3a875053f403dea0572e54249fc86e0bdcf))
- add unarchive, status column, and archived login message ([1b137bd](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/1b137bdd781e09480fb3d1ce636a466c369b096b))
- replace delete user with archive (soft-disable) ([623b204](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/623b2044f82f594059457211f4998cc3a91477d9))
- add bulk delete assignments with sidebar navigation ([e2e30f0](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e2e30f0ba975612b0bc442c9465ddcc08e9182da))
- subjectdemographics subtype of subject schema ([0f9e67d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/0f9e67d468cb6dd1955eeae7bfee176836a8c9b1))
- new query to get custom id subjects dob and sex ([842857c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/842857c896e8331b14fd618441f311c1dd31c93f))
- make it so that dob and sex are locked if custom subject already has one in session form ([5228aa8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5228aa8f1c3917545a27428a753cc2435a8dd970))
- adjust backend to deal with default group subjects ([4afd9ae](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4afd9aee7c47209dab1ec4fc480370d1fd005573))
- adjust custom id query to find default group ([ed5a892](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ed5a8923b988f08820adb86bd7bf36030a1c8fa2))
- update backend to allow admins to see groupless custom ids ([ec752b8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ec752b8a5b69fc12d97475ad786ba4eecacf8c8b))
- adjust query to allow admins to see groupless custom ids ([5e33d48](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5e33d48ce7eb9867c6fd54f72455eb3cc0376716))
- **web:** let admins switch to any group ([9ba1e9b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9ba1e9bbc0e9382a1af3675f135e2e2991380bbf))
- **web:** log in from a click anywhere on a demo user's row ([2bd627a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2bd627a3eb1f8c0a3375f070cf7de1882941492c))
- **web:** brand the demo login dialog with the Open Data Capture logo ([b7f6cad](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b7f6cad119a6c34a5892ba69a7e45a90a68e6893))
- **react-core:** add copy-to-clipboard button to error page ([b41eb4e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b41eb4eb82374cb0fe01f31c874f9346811964e8))
- add search submit guard to datahub page ([e80d563](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e80d563beec26fda5b8b0bc80b1563a537300e5f))
- add search submit guard stopping page from reloading ([66d794d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/66d794dd03e16792f63b1b05c1d83c95a5644fe5))
- **web:** open the demo login information over the login page ([4015e97](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4015e9762c3fb9cf17abba94df09ac7d83f5bb87))
- **gateway:** serve a landing page on the gateway root ([cdba51f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/cdba51f5ec1baf8c4bb6da608fb549f7739086e0))
- add subjects backend api call to return custom ids ([1e24295](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/1e24295fa50a1e6e01cecb47e2f74e5a4363ad90))
- add new useSubjectCustomIdsQuery mutation and test file ([4340bf1](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4340bf1be37f6211b7caf90201181c7fe80d9f51))
- add custom ids type to subject object file ([cbc5759](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/cbc575975889bf12abaee6d5b0d3d952e1a6cf9c))
- change custom ids query to only return the ids ([15ddb88](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/15ddb8882e33897a1c0eac6dad46a8b17c0329d4))
- add return functionality to manage user form ([db5f6ac](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/db5f6ac4b97360a684713f9326fa26d7e21982a3))
- **web:** show when each instrument was added, and line up the rows ([687d679](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/687d6793d9863860529620fef92dbf60419c0c62))
- **web:** tag each series instrument with its creation date ([538f10a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/538f10a97313235b37ba4e902dffec33b4fbfb5c))
- translate the remaining interface strings into Spanish ([e26833d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e26833dc021f5c0ea2c5088c1e47bc29ecd5dc39))

### Bug Fixes

- require node 24.22.1 for the october 2026 security releases ([18c1414](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/18c14141e2e65cda6312deabc12ae9819bf0b800))
- **api:** sync a re-added instrument repo with its new token ([4005c6b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4005c6b8b1f2e18376d6f703227d0e8e6a52798f))
- **api:** refuse re-adding an instrument repo the caller cannot update ([d5472af](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d5472afda0a183bd6bb71152304165c55d002207))
- **web:** hide file instruments from remote assignment ([14856b1](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/14856b15b175f40ae12ce60cb116d7b939e9ab41))
- **api:** refuse remote assignment of file instruments ([2b1b6f6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2b1b6f677b4a2082f704cc99d54f54f333c8f6e7))
- **api:** scope instrument record updates by update rules ([d14bad9](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d14bad9a52c9f07aaa21bdd1f37c76b99b522b1b))
- count every instrument edition on the dashboard ([6711523](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/671152306ad958bb73934099df7970d7481d9afc))
- **web:** accept record fields in CSV upload ([3b68f72](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3b68f72abbb84967482d68a22bedca2cf4363742))
- **web:** accept literal, literal union and native enum fields in CSV upload ([f794197](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f79419700cc24c3bbd5bc2762e2b723e2dbb7d94))
- **web:** name the column and Zod type when a CSV upload field is unsupported ([622efe6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/622efe620b40ef361308c9f8d08afddc02862b8e))
- **web:** keep a nav group open on pages beneath its links ([a8c880a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a8c880a1c81e1dd9216f51de457fdb19a3b04908))
- **web:** separate the send email tag colour and rename colour mode labels ([3d503b8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3d503b81cc9ed60f9247b7f477d21b68d315ca9a))
- **playground:** stop matching instrument ids in the selector search ([5219572](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5219572cdac9878df2ea729d497e7ba3c36a2270))
- **web:** add accessible legend to dashboard trends ([3cc4e0c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3cc4e0c6c7725113cf81093bb2c9f135476fcddf))
- **playground:** search instruments by label ([806642e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/806642ee202fcdd6eeb7a5248c4a554e19251615))
- **runtime-v1:** bump vendored dompurify to 3.4.17 ([fadb531](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fadb531457ffeb07dc1fb6724feabff47fb1104b))
- **runtime-internal:** serve every data URL static asset from the worker ([b2ea990](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b2ea9909c51692c04a3e9039a885361292ffab75))
- **playground-url:** embed SVG files as text in CLI share links ([f1ef909](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f1ef9091264057bf33d9640d8e23444846ced386))
- report the status for an error response with an empty body ([4c3e246](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4c3e2462935d19d487a734625fbd9478bc57652d))
- **playground:** submit the JSPsych example's trials array ([eb47f8b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/eb47f8bec2a9577af41958d56fa117c6063ff7fe))
- **outreach:** exclude draft blog posts from site and sitemap ([44ac21b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/44ac21baa80cde3224a7b0cad2bfa5fb0936acc9))
- **api:** omit assignment encryptionKeyPair from default Prisma selects ([6b5640d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6b5640d7559c793195d8ef4874c4c6c5ff21e38f))
- accept FILE and SERIES in odc-cli instruments list --kind ([da75246](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/da75246a9c55e69d0d0bc16d73b06cd17f39b0a4))
- put @staticmethod above the auth decorators in odc-cli ([8ffcbd0](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8ffcbd09d0f140e9eb9a33786d9a7c040b9d75e3))
- **web:** fit both repository tables to the page at a 1280px viewport ([b88a63b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b88a63b66abd820217200e2723d33b9a82955a8a))
- address review on the activity log's schema, ability and test hooks ([7a663e6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7a663e6ed8524767d9413d545c3a6532648305dc))
- **web:** hold every activity log cell to one line and widen its repository column ([02ceddd](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/02cedddc583c29f1d8e4a5b0f2ab4f0b55c984a5))
- correct the activity log's naming, scoping and presentation ([d2cf1e6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d2cf1e6aa34c2f00e293a1b69ef87e784b885c02))
- **instrument-guidelines:** tell agents to bump the edition of a modified instrument ([3dfff3f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3dfff3fa8b03dd61e2adfa838d382a4f917a6a1e))
- **api:** scan for addresses to redact in linear time ([cef40dd](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/cef40dd97080a0ba9bccf831394ec7c598c1d00b))
- ignore generated Playwright artifacts ([6db417c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6db417ca9d4f08d8533850935f83787a20b099c8))
- **web:** split each record array field on its first colon only ([3308f49](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3308f49406f67e6b2487e55683269172ea7e7a70))
- **web:** reject a record array cell that is missing its closing parenthesis ([63935eb](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/63935eb7f773914f449a17b42dedd572a6ff9896))
- **web:** offer a retry when every bulk email in the batch failed ([fed5a3b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fed5a3b51e3f14df66de3ce32241ab763768db9d))
- **web:** save the mail configuration when email is enabled ([5f9796d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5f9796da112a4a46942bc4c5d6fdc2c5d75b48e6))
- send odc-cli's --min-date with a timezone ([1a34ac7](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/1a34ac7febc6ee68c98f4c0afb61107614d18e92))
- **schemas:** parse dates as ISO 8601 date-times instead of coercing them ([1520a9c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/1520a9cf16a6a43c1fc66b77201cb7cff85eb430))
- **react-core:** focus the first invalid field after a failed submit ([7b57715](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7b57715d0d78732919b5d0567fb77bb3cd2e7751))
- **web:** align remote assignment tables with the datahub subject table ([4db3225](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4db3225352bb55d7e8a3c30e2acde1fe67590a63))
- **web:** cap the column mapping table so a wide file cannot push the wizard's controls off screen ([808de17](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/808de17cb84eb6d4ac1227eeb67400a8930251d6))
- **web:** sort the active language checkboxes by name ([77d3f18](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/77d3f18636d9f1ef1d625c97d725a8b498f4b29f))
- **web:** scope the email send pickers to active languages ([a59dbdb](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a59dbdb2cfb1fee91261027f21f15883ee4d47e4))
- **web:** scope email template languages to active languages ([c87ce30](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c87ce30286c1525bfe6896556fecd86f67211fd3))
- **schemas:** add Spanish to the default email templates ([5bab71e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5bab71e9d4b3c27be14dee25de68195f53e0e298))
- **web:** carry the hub's charts over to recharts 3 ([e23dd15](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e23dd15cde45f2674f8716124bf877358800a316))
- **web,api:** confine a series lookup to the caller's groups and derive the timeframe ([686c147](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/686c147b2051281c2e865717591b21cd7f36c3c6))
- **web,api:** address all 10 review issues on datahub instrument hub ([ac05548](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ac05548ec97b191eedbd7153f0a256ee878709a2))
- **web:** confirm before ending the session from the mobile menu ([33d220a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/33d220a7afb0afb5ae61b8de7087a6c765061951))
- **react-core:** report too many files in the dropzone as a count error ([dfe11a6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/dfe11a65a9727178b7a17052d5683b24543ea9a7))
- **web:** keep the Add Group form when creating the group fails ([d194eb6](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d194eb6d4d308934e4e8679ddd381c9ee3f76061))
- **web:** number bulk paste parse errors by the line in the user's file ([d3695b9](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d3695b9d070a3b0a3b1c19eab12513ca4b934c29))
- **react-core:** show measures declaring the deprecated hidden: false ([f38ff7f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f38ff7f500f8266d781c9acaf31e32c625e5defc))
- **web:** stop the upload instrument list re-rendering while it loads ([46764c7](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/46764c728636e2f876a23fadcd597240461cd3de))
- **instrument-library:** show the happiness missing-reason error under its field ([1d7fe73](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/1d7fe73f4f5089c2be1665b38645f78a7c77f821))
- **instrument-library:** correct copy errors in the demographics and happiness forms ([bc96756](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/bc967569af7db87f9ef9c67dac4a5188ce018bae))
- **instrument-library:** accept a lowercase postal code and an age at immigration of 0 ([67337e0](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/67337e0d990e40471394f8706097479db6c7eb38))
- **instrument-bundler:** resolve subpaths of scoped runtime packages to .js ([fef4bcf](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fef4bcff268c783570b0b11ce74a75e94523bb1a))
- **instrument-bundler:** stop reporting an internal TypeError on failed builds ([7143a28](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7143a281298bcb5be2fc66d8a8c3a2240913a29e))
- **playground:** load the default template after deleting an instrument ([2daf0ce](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2daf0ce519ce89df12cc075e28f79b79f76e068c))
- **playground:** keep the active file when a background tab closes ([9462a31](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9462a3103d6ad25a1ba7e5ec2025c35fb011de6a))
- **playground:** disable Save for examples and templates ([1ac73b8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/1ac73b81895d51f257e76c1ce5847214a3ee176f))
- **playground:** submit a message from the static-assets example ([21750a5](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/21750a5617dd0e1d1b073772183e81915052f7d8))
- **web:** keep handled mutation failures off the route error boundary ([b281d60](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b281d603b403b64a0a6529c98a78328dadd72a44))
- **web:** stop aborting instrument repository imports after 10 seconds ([9945d6d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9945d6d663e15c77c0bc69aae146674a81c3829e))
- **schemas:** accept international and grouped national phone numbers ([09eba8e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/09eba8ea862d9dc930cff0ede5793ea7b63480c8))
- **web:** explain a rejected password in the account page dialog ([361ad65](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/361ad65a145a25da1ccde6ad412c55672ca910d1))
- **web:** keep unsaved profile edits when the user query refetches ([7bd410a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7bd410ae327906b9006086ffb0725add9fea5ef3))
- **web:** ignore the custom logo size while the login image is hidden ([ec28908](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ec289088092b856ae307c0eb7b09bc7edaa30b2c))
- **web:** fall back through languages for the narrow-screen login heading ([e5ff0ca](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e5ff0cac3267664180e1124f7980331fee32a246))
- **web:** prefetch audit logs under the key the table reads ([9b1bae0](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9b1bae0c3a978d11ac8afd1f21301a79766746a0))
- **web:** sort audit logs oldest first on the first time header click ([ee8b928](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ee8b9287c17efb2d29b71918e82aa6272f6d1275))
- **web:** stop the About uptime counter running a second ahead ([dfd8b7b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/dfd8b7b9f64bfd66943a33e7b0e084c155cfc691))
- **web:** fetch a fresh API uptime when the About page opens ([0ff821c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/0ff821cdb0a4c08b11c1d07a256bc4be54c2daaf))
- **web:** show only the latest edition of each instrument in the repository view ([362b134](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/362b134aa8a2becdb9c8c00e9a97e5567f8cf94f))
- **web:** restore the measure-select placeholder for the instrument graph ([5657bbc](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5657bbc8494529c2e1bc397d13c99a333d326790))
- **outreach:** use the blog title in metadata ([17631a5](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/17631a560e20c978fa36f081e0246470a9725500))
- **web:** preserve instrument showcase tag options ([6ac367a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6ac367a4d3f47e0f7809bd3cdf79d2c0bb52744c))
- **outreach:** translate the Runtime Core API sidebar label to French ([c6f406b](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c6f406b5afa7abf0ce7be74724781f6728a3975a))
- **outreach:** translate docs sidebar section labels to French ([c130338](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c130338fc8482b9d1ad37514e8f2b93f5800f0f8))
- **testing:** update turbo task graph for test:e2e cache ([ccb59d9](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ccb59d9d328f134fd9254b8c117ce427aa72ecb4))
- **instrument-bundler:** bundle files with upper-case extensions ([b6f4077](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b6f4077d4acdc13f234e2f4179ca806626dde92c))
- **runtime-core:** preserve snake case keys ([5c6e571](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5c6e5718468465063ba395480a62094560d8fe76))
- **web:** keep the search params when switching datahub tabs ([cc70965](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/cc709653319c153cfb9095e63c684b0353a217c2))
- **web:** address the instrument hub review ([f6054c1](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f6054c1727c66bd7884352150f0d81bbab8e52dd))
- **api:** stop the in-memory replica set when the app shuts down ([c33bb42](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c33bb425bbe6e7e5b89ef4b3a348f77967592014))
- **web:** reconcile the subject hub with main's phone-layout and admin-instruments changes ([2d22f68](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2d22f68558f1ac31427df3a4393e34e65b8ecc6c))
- **web:** stop filter controls crowding out search bars on phones ([5fc4fd5](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5fc4fd5cbd372251c657fe07e773e8ee4ce92aa9))
- **instrument-utils:** leave measures on unrevealed dynamic questions out of the results summary ([550aa27](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/550aa2746ecf97af5618dba13dc3a681314dd7db))
- **api:** mask email addresses in mail failure logs and audit entries ([f7557d4](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f7557d43996d577ecf7bc0e488f9d337dd5fbc26))
- **instrument-utils:** read const measures from their ref in the results summary ([003c244](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/003c24453637bcd422ce2d839cc8cd4e66f93e02))
- **api:** delete record files when deleting records or subjects ([2214e7f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2214e7f84615bca9a0cd8f52124643ee92520791))
- **web:** open /admin/instruments without rewriting its address ([dd820d8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/dd820d8cef2c494df72fd909bd9267dad04196f0))
- **testing:** navigate wizard e2e spec to ?mode=create ([f753370](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f75337096cddc7f94b3c634149299ed774cbc6dc))
- **api:** answer the has-record filter for a caller who may read no records ([53b54e7](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/53b54e75cc925684faf731d83003dddd69352167))
- **web:** show one error for an invalid custom identifier ([8a69991](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8a69991767de595465532ffeae64db981c6e6db9))
- **api:** export the records a non-admin may read ([e2007a7](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e2007a7b1b968f627dcc761e31666bfbecc815c2))
- **schemas:** keep visibility on computed instrument measures ([68417c5](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/68417c574af6f004a4a7eb061ef6ed30f852cef8))
- **api:** check the group, instrument and subject a single assignment names ([3a601a8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/3a601a8a6b35f5d925db4dc73aa497baf2078653))
- let odc-cli read passwords from stdin ([74511d2](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/74511d211e20121a538dc97fbab5d3de236e0b97))
- stop proxying /storage to rustfs while storage is disabled ([9f24e00](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9f24e0036835937a52c6de4a9e1e0d65b43ae7e7))
- publish new installs' compose ports on loopback only ([a220888](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a220888bfc35163c1564827c9201c0f02274ec68))
- **web:** move the user password fixes onto the new user page ([06d3da9](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/06d3da96b2799976a43ed05e071f206d851c9a9f))
- **testing:** wait for the instrument rows before measuring their columns ([c9a93e0](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c9a93e0996005db0f3ee1ee367bc23208bbc5394))
- **web:** stop the strength meter flagging an untouched password field ([dfb70a1](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/dfb70a1b7023354e0acefe367a74275014b00fd9))
- **web:** stop saved credentials autofilling the user edit sheet ([99a5a09](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/99a5a09bfc80145e488b9ca28ba0038b4024c91d))
- **web:** cover the _app language reconciliation wiring and address review ([014df57](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/014df5757975184ccd678986b390a4b771acbd7b))
- address review — upload error fallback, toggle wiring, docs ([8167d77](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8167d77e901c3ebae60c9213a876169f1b09bd42))
- scope the complete translation checks ([2965fcf](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/2965fcf6276c0b50246e78ff20487bd801ca0b23))
- add the missing es translations exposed by requireCompleteTranslations ([ba7ed1a](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ba7ed1ae2f7630b906653b9bd6e75cdeee613c29))
- address PR review — unify gateway language policy, move side-effect to services ([f63d623](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f63d6233307fa1a103fa92fb93ec9e378169d1f9))
- resolve a deactivated language before the app renders ([e753efe](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e753efe5c5599771b8165361cb7f3992e77a82f2))

### Performance

- **api:** read instrument bundles only for uncached instances ([7a121c0](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7a121c0af7ea0d28783a7daf2aa0de62b09e3f92))
- page the activity log instead of loading its whole history ([ae42b88](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/ae42b88d100094878d7c3b3bce7acfa2af77453c))
- **api:** group the has-record subject ids in the database ([4c5a518](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/4c5a51811944222e7274a9c2dbad1ea280475146))
- **web:** match export rows against a set of listed subject ids ([508e7ab](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/508e7abf5054b986e4dae0006ff2850878b0fb50))

## 2.5.2

### Bug Fixes

- write odc-cli's stored token readable by its owner only ([8d5e642](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8d5e642e863308fa9f08657e0a64c8ba51c7c45a))
- **api:** validate a remote submission before creating its session ([a5174d7](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a5174d707fb71731be67716cae830f59d9aafa67))
- **api:** file a remote session under the assignment's own group ([5ae4b60](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5ae4b6076e702535df9fd4940e3fdb591dd66a80))
- **api:** keep patients' submissions out of the synchronizer's logs ([24378a7](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/24378a7d593bd0b7d14d9d4c854e253c64e92c22))
- **gateway:** bound the assignment id the verification route stores ([d15a4e9](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d15a4e95c66e54f8df9a94adf34c0708025542a1))
- **api:** check the caller may update an assignment before cancelling it ([96cb228](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/96cb228a44acadea6ff3efcd3a78d9ed001312f2))
- **api:** stop returning an assignment's private key when it is created ([e8a9729](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/e8a9729b6e01a8ea800e314338e25bfe59c56ec1))
- generate the .env file readable by its owner only ([c32430d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c32430db2671bfa41a1f366f7d11c24073536ca7))
- **api:** cap a gateway synchronization pass at five minutes ([43b7888](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/43b78889d71ca6cb52c301d6b0cb08b9bff4ee7a))
- **api:** scope the group and user a new session names to the caller ([d6966cf](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/d6966cf6f670230ff42f5d74eac3a01c76242859))
- **api:** delete the sessions a batch inserted when their read-back fails ([aeb0f0f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/aeb0f0f021c00fcc2cdbfa8b34dd85c65e27b02e))
- **api:** drop the subject read-back and fail loudly on a session read-back gap ([9a40e2c](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9a40e2cbdbf89f5a9c604c06efafba1d80123b59))
- **api:** stop gateway synchronizations from overlapping ([a45c97f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a45c97fa9f1e22c0f8e923f1e8e134d6d895d3aa))

### Performance

- **api:** batch session creation and scope the upload response ([24e3775](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/24e37759bc97f131b52b881faf7aca54bec9485a))

## 2.5.1

### Bug Fixes

- **playground:** read the preview origin at runtime instead of build time ([8022973](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8022973190d14c73162afd6b33876bd9911c3b78))
- **api:** open a new connection for every gateway request ([c3f3e79](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c3f3e793c7dfa62f23c0234dd5978468d5cdfea7))
- **api:** refuse the instrument token everywhere but instrument upload ([0826634](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/0826634945734767d7529bad494af2d7ef2278f9))

## 2.5.0

### Features

- **web:** drop the empty-state row from the permissions table ([f395257](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f395257928c510535ce50e730acab88251d6b1a7))
- **web:** show a grant scope as plain text, marking every-group grants with an icon ([8ea344f](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8ea344f50fd2f91a8e758fe339ba3fb4be762b9f))
- **web:** style the add-permission row like the grants above it ([7725b39](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7725b39b012b2a812d528c2c451ffbbbd559b952))
- **web:** hold the permissions table columns still and match the add control to remove ([7da8beb](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7da8bebb198affdbf4ba8d62907e26940876bf2a))
- **web:** put the add-permission controls in the table footer ([c284b65](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/c284b65a77574b658f7a5916f1a06cd586b52583))
- **web:** reorder the user page and give scopes a visible chip ([04c2b50](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/04c2b50066ea6ff3cd5e23148ac3f8a5bf83ae53))
- **web:** drop the back link from the user page ([fa315ef](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fa315ef92d1f52370cd3949016e9795641cdd9df))
- **web:** lay the user page out as identity, permissions, account and delete cards ([9773f7d](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9773f7debff1d2b6c8d8f9612f6a49adf0314cb6))
- **web:** manage a user and their permissions on a dedicated page ([46046b4](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/46046b40e0bf7a311b3a7b1a105e8a9bbd1d4c51))
- **api:** confine additional permissions to a group ([8c4cbee](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/8c4cbeeedc55f953b2eb387427ebdbe914a99451))

### Bug Fixes

- **playground:** keep the desktop layout in the preview frame ([35e5ef1](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/35e5ef15ccad675e6589c6bf590c07e277711c19))
- **playground:** run instrument previews on a second origin ([66c1425](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/66c1425a3f3057be54695035175fa564c9801905))
- **api:** return only the records an upload wrote, not every group's ([49fd5a9](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/49fd5a9476f2c6e6169e6d74da821e3fef9c472e))
- **web:** stop refetching the instrument bundle when the window regains focus ([7fd9025](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/7fd90256f60f9f14415bd200d80947e947903238))
- **web:** truncate a long label in the permissions table selects with an ellipsis ([6398fbe](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/6398fbe9ded482a9610e0b4e385f6bbd8a27e03b))
- **api:** match uploaded instruments when validating series items ([9f435e3](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/9f435e3e5038564d7caaf6e0d1391884be0c6164))

## 2.4.0

### Features

- **playground:** surface the API's own error message when an upload fails ([188ad51](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/188ad51f003692d03950d65670c27a23c851732b))
- **playground:** block bundle upload while the editor reports type errors ([5498dca](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/5498dcabd30f2e86654fe2dd7017ac63168d17a7))

### Bug Fixes

- **playground:** match preview mode help tooltip to libui tooltip styling ([fa58149](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/fa58149996c2d6300402ce33282412a1c0c0cd2f))
- **playground:** replace inner Radix tooltip with CSS-only tooltip in ShareButton ([746db5e](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/746db5ed361f5a8028138cce05c0627e23f7e2ae))

## 2.3.1

### Bug Fixes

- **playground-url:** carry the share link payload in the URL fragment ([a78fdbd](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/a78fdbd04c0073d660ba31f082c23e6cd747414f))

## 2.3.0

### Features

- adjust loaded permissions with a a useMemo hook to fix initial loading ([eabbde8](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/eabbde85879ec894067be32f94ea43836f211291))
- enforce conventional commits and generate the changelog from them ([b7073d2](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/b7073d2dc60f4cd79cccde4dab72bf02a5932e57))
- **web:** redesign the audit log filters as a per-facet filter bar ([63054fe](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/63054fe4d7611a78f53c924a5a495e9327959c7d))

### Bug Fixes

- close the three bugs documented by the packages/\* coverage pass ([1ffd7da](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/1ffd7da87f948d3a91c64642842b29bead1707f4))
- administer each item of a skipProgress series as a fresh form ([f06b4ff](https://github.com/DouglasNeuroinformatics/OpenDataCapture/commit/f06b4ff880e654bd49b2441f2eba82f8035236c4))

## 2.0.0

### Overview

This release introduces **file instruments**: instruments whose responses are uploaded files (for example single documents or multi-file MRI scan sessions) rather than form data. To support this, Open Data Capture can now use an **S3-compatible object storage service**. Files are not stored in MongoDB; the browser uploads and downloads them directly via short-lived presigned URLs, and only file metadata is kept in the database.

The default Docker Compose stack now ships a self-hosted [RustFS](https://rustfs.com) service for this purpose.

> **This is a non-breaking upgrade.** Object storage is opt-in via the new `STORAGE_ENABLED` flag, which defaults to `false`. Existing deployments upgrade and boot unchanged; everything except file instruments works exactly as before. File instruments only become available once you enable storage (see below). When `STORAGE_ENABLED=false`, attempting to create a file-instrument record returns a clear `503 Service Unavailable` rather than failing at startup.

### What's new

- **File instruments** — a new `FILE` instrument kind with one or more file groups, each constrained by an allowed file type and a `count` (`min`/`max`).
- **Object storage service** — a new `rustfs` service in the Compose stack, backed by a `./rustfs/data` volume.
- **Direct browser uploads/downloads** — files transfer directly between the browser and the storage service using presigned URLs, keeping large transfers off the API.
- Two demo file instruments (`ARBITRARY_SINGLE_FILE`, `MRI_SCAN_SESSION`) are now seeded by the demo data.

### New environment variables

The following variables have been added (see `.env.template`). "Required" means required **only when `STORAGE_ENABLED=true`**; when storage is disabled these are ignored.

| Variable                  | Required | Description                                                                                                                                                                                                                                       |
| ------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `STORAGE_ENABLED`         | No       | Master switch for object storage / file instruments (default `false`). When `true`, the four variables marked "Yes" must all be set or the API refuses to start.                                                                                  |
| `STORAGE_ENDPOINT`        | Yes      | Internal endpoint the API uses for S3 API calls. In Compose this is `http://rustfs:9000`.                                                                                                                                                         |
| `STORAGE_PUBLIC_ENDPOINT` | No       | Externally reachable endpoint embedded in presigned URLs. Defaults to `http://localhost:${APP_PORT}/storage`, which Caddy proxies to `rustfs`. Set this to your public storage URL (e.g. `https://your-domain.com/storage`) for real deployments. |
| `STORAGE_ACCESS_KEY`      | Yes      | S3 access key. Also used as the RustFS admin access key in the Compose stack.                                                                                                                                                                     |
| `STORAGE_SECRET_KEY`      | Yes      | S3 secret key. Also used as the RustFS admin secret key in the Compose stack.                                                                                                                                                                     |
| `STORAGE_BUCKET`          | Yes      | Bucket name where files are stored (default `open-data-capture`). Created automatically on startup if absent.                                                                                                                                     |
| `STORAGE_REGION`          | No       | Region name. Can be any value for self-hosted S3 (default `us-east-1`).                                                                                                                                                                           |
| `RUSTFS_VERSION`          | No       | RustFS image tag for the Compose stack (default `latest`).                                                                                                                                                                                        |

### Upgrading without enabling storage

If you don't need file instruments yet, **no action is required** — pull the new images and restart. `STORAGE_ENABLED` defaults to `false`, the bundled `rustfs` container boots with placeholder credentials but is otherwise unused, and the rest of the application is unchanged.

To enable file instruments later, follow the steps below.

### Enabling object storage

#### 1. Add the storage configuration

Set `STORAGE_ENABLED=true` and provide the storage credentials. If you generate your `.env` with `scripts/generate-env.sh`, re-run it — it now generates `STORAGE_ACCESS_KEY` and `STORAGE_SECRET_KEY` for you. **Back up your existing `.env` first**, since regenerating will also produce new values for other secrets.

Otherwise, copy the new `STORAGE_*` entries from `.env.template` into your existing `.env` and fill them in. At minimum:

```sh
STORAGE_ENABLED=true
STORAGE_ENDPOINT=http://rustfs:9000
STORAGE_PUBLIC_ENDPOINT=
STORAGE_ACCESS_KEY=$(openssl rand -hex 16)
STORAGE_SECRET_KEY=$(openssl rand -hex 32)
STORAGE_BUCKET=open-data-capture
STORAGE_REGION=us-east-1
```

When `STORAGE_ENABLED=true`, all of `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `STORAGE_BUCKET` and `STORAGE_ENDPOINT` must be set or the API will refuse to start. Leave `STORAGE_PUBLIC_ENDPOINT` blank to use the Caddy-proxied default (`http://localhost:${APP_PORT}/storage`). Set it explicitly to your externally accessible storage URL for a production deployment behind a custom domain.

#### 2. Update your reverse proxy

The bundled `Caddyfile` now proxies `/storage/*` to the storage service so the browser can reach presigned URLs:

```caddy
handle_path /storage/* {
    reverse_proxy rustfs:9000 {
        header_up Host rustfs:9000
    }
}
```

If you use the bundled Caddy configuration, pull the updated `Caddyfile`. **If you run your own reverse proxy**, add an equivalent route forwarding `/storage/*` to the storage service on port `9000`, and ensure the upstream `Host` header matches the storage host. Otherwise, set `STORAGE_PUBLIC_ENDPOINT` to a URL your users' browsers can reach directly.

#### 3. Pull the updated Compose stack and restart

The updated `docker-compose.yaml` adds the `rustfs` service (with a `./rustfs/data` bind mount) and wires the new variables into the `api` service. Make sure `./rustfs/data` is on persistent, backed-up storage.

```sh
docker compose pull
docker compose up -d
```

On first boot the API creates the `STORAGE_BUCKET` automatically if it does not already exist.

### Backups

File contents now live in object storage, **not** in MongoDB. Update your backup strategy to include the storage volume (`./rustfs/data` for the bundled stack, or your S3 bucket) alongside your existing database backups. A database backup alone will no longer capture uploaded files.

### Notes

- File uploads and downloads go directly from the browser to the storage service via presigned URLs, so the storage `STORAGE_PUBLIC_ENDPOINT` must be reachable from end users' browsers, not just from the API container.
- If you supply your own managed S3 (e.g. AWS S3, MinIO) instead of the bundled RustFS, point `STORAGE_ENDPOINT`/`STORAGE_PUBLIC_ENDPOINT` at it, set the matching credentials and region, and you can drop the `rustfs` service.
