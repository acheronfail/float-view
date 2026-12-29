use std::{env, fs, path::PathBuf, process::Command};

fn main() {
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    println!("cargo:rerun-if-changed=FloatView.ico");
    println!("cargo:rerun-if-changed=app.rc");
    println!("cargo:rerun-if-env-changed=FLOAT_VIEW_VERSION");
    println!("cargo:rerun-if-env-changed=FLOAT_VIEW_MARKETING_VERSION");
    println!("cargo:rerun-if-env-changed=FLOAT_VIEW_BUILD_NUMBER");
    let version = env::var("FLOAT_VIEW_VERSION").unwrap_or_else(|_| "dev".into());
    assert!(
        version
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b".-".contains(&c))
    );
    let marketing = env::var("FLOAT_VIEW_MARKETING_VERSION").unwrap_or_else(|_| "0.0.0".into());
    assert!(
        marketing.split('.').count() == 3
            && marketing.split('.').all(|part| part.parse::<u16>().is_ok()),
        "Windows product version requires three 16-bit components"
    );
    let build: u32 = env::var("FLOAT_VIEW_BUILD_NUMBER")
        .map(|v| v.parse().expect("Invalid build number"))
        .unwrap_or(0);
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let script = out.join("app.rc");
    let source = include_str!("app.rc")
        .replace("@DISPLAY@", &version)
        .replace("@MARKETING@", &marketing.replace('.', ","))
        .replace("@BUILD@", &build.to_string())
        .replace("@WORDS@", &format!("{},{}", build >> 16, build & 0xffff));
    fs::write(&script, source).unwrap();
    let msvc = env::var("CARGO_CFG_TARGET_ENV").unwrap() == "msvc";
    let resource = out.join(if msvc { "app.res" } else { "app.o" });
    let mut cmd = if msvc {
        // The SDK resource compiler isn't on PATH in an ordinary PowerShell
        // session. Use the selected SDK before falling back to a developer shell.
        #[cfg(windows)]
        let mut rc = cc::windows_registry::find(&env::var("TARGET").unwrap(), "rc.exe")
            .unwrap_or_else(|| Command::new("rc.exe"));
        #[cfg(not(windows))]
        let mut rc = Command::new("rc.exe");
        rc.args(["/nologo", "/fo"]).arg(&resource).arg(script);
        rc
    } else {
        let mut rc = Command::new("x86_64-w64-mingw32-windres");
        rc.args(["-O", "coff", "-i"])
            .arg(script)
            .arg("-o")
            .arg(&resource);
        rc
    };
    assert!(
        cmd.status()
            .expect("Install the Windows SDK or MinGW resource compiler")
            .success()
    );
    println!(
        "cargo:rustc-link-arg-bin=float-view-windows={}",
        resource.display()
    );
}
