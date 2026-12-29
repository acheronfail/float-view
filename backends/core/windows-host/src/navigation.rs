//! Only the app document may be loaded. WebView2 reports canonical absolute
//! URLs, including normalized IP literals, for top-level and popup requests.
#[derive(Debug, PartialEq, Eq)]
pub enum Navigation {
    App,
    External,
    Block,
}

pub fn decide(page: &str, uri: &str, gesture: bool, popup: bool) -> Navigation {
    if !popup && uri.split('#').next() == Some(page) {
        return Navigation::App;
    }
    if !gesture
        || uri.len() > 8192
        || uri.contains(['\\', '\0'])
        || uri.chars().any(char::is_control)
    {
        return Navigation::Block;
    }
    let Ok(url) = uri.parse::<http::Uri>() else {
        return Navigation::Block;
    };
    let Some(host) = url.host() else {
        return Navigation::Block;
    };
    let host = host.trim_end_matches('.').to_ascii_lowercase();
    if matches!(url.scheme_str(), Some("http" | "https"))
        && url.authority().is_some_and(|a| !a.as_str().contains('@'))
        && host.contains('.')
        && host
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
        && host
            .rsplit('.')
            .next()
            .is_some_and(|last| last.bytes().any(|c| c.is_ascii_alphabetic()))
        && !host.ends_with(".localhost")
    {
        Navigation::External
    } else {
        Navigation::Block
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const PAGE: &str = "http://127.0.0.1:1234/";
    #[test]
    fn app_navigations_are_exact_and_external_links_require_a_gesture() {
        assert_eq!(decide(PAGE, PAGE, false, false), Navigation::App);
        assert_eq!(
            decide(PAGE, &format!("{PAGE}#settings"), false, false),
            Navigation::App
        );
        assert_eq!(decide(PAGE, PAGE, true, true), Navigation::Block);
        for popup in [false, true] {
            let link = "https://example.org/help?query=1#more";
            assert_eq!(decide(PAGE, link, true, popup), Navigation::External);
            assert_eq!(decide(PAGE, link, false, popup), Navigation::Block);
            for url in [
                "javascript:alert(1)",
                "file:///a",
                "ms-settings:privacy",
                "http://127.0.0.2/",
                "http://localhost.:1234/",
                "http://a.LocalHost/",
                "http://[::1]/",
                "http://[::ffff:127.0.0.1]/",
                "http://127.0.0.1:1234/api/bootstrap",
                "https://a@elsewhere.org/",
                "https://example.org\\thing",
            ] {
                assert_eq!(decide(PAGE, url, true, popup), Navigation::Block, "{url}");
            }
        }
    }
}
