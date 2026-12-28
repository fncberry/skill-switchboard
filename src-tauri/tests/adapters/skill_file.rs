use skill_switchboard_lib::model::Problem;
use skill_switchboard_lib::skill_file::parse;

fn description(yaml: &str) -> Option<String> {
    parse(&format!("---\nname: a\n{yaml}\n---\nBody")).description
}

#[test]
fn reads_plain_quoted_and_wrapped_descriptions() {
    assert_eq!(
        description("description: Plain text").unwrap(),
        "Plain text"
    );
    assert_eq!(
        description("description: \"Quoted: text\"").unwrap(),
        "Quoted: text"
    );
    assert_eq!(
        description("description: >-\n  Two\n  lines").unwrap(),
        "Two lines"
    );
    assert_eq!(description("description: 한글 설명").unwrap(), "한글 설명");
}

#[test]
fn repairs_values_that_are_not_valid_yaml_but_common() {
    let text = "description: Runs checks: lint, don't skip";
    assert_eq!(description(text).unwrap(), "Runs checks: lint, don't skip");
    let other_key = "argument-hint: [base] [focus]\ndescription: Fine";
    assert_eq!(description(other_key).unwrap(), "Fine");
}

#[test]
fn unknown_keys_and_windows_line_ends_are_fine() {
    let details =
        parse("\u{feff}---\r\nname: a\r\nmetadata:\r\n  x: 1\r\ndescription: Hi\r\n---\r\n");
    assert_eq!(details.name.as_deref(), Some("a"));
    assert_eq!(details.description.as_deref(), Some("Hi"));
    assert_eq!(details.problem, None);
}

#[test]
fn names_what_is_wrong() {
    let problem = |text| parse(text).problem;
    assert_eq!(problem(""), Some(Problem::MissingFrontmatter));
    assert_eq!(problem("# Title"), Some(Problem::MissingFrontmatter));
    assert_eq!(
        problem("---\nname: never closed"),
        Some(Problem::MissingFrontmatter)
    );
    assert_eq!(
        problem("---\nname: a\n---\n"),
        Some(Problem::MissingDescription)
    );
    assert_eq!(
        problem("---\nname: a\ndescription:\n---\n"),
        Some(Problem::MissingDescription)
    );
    assert_eq!(
        problem("---\nname: [a\n  b: {\n---\n"),
        Some(Problem::InvalidFrontmatter)
    );
}

#[test]
fn markup_stays_plain_text() {
    let text = "description: <img src=x onerror=alert(1)> `rm -rf`";
    assert_eq!(
        description(text).unwrap(),
        "<img src=x onerror=alert(1)> `rm -rf`"
    );
}
