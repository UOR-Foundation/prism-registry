Feature: registry

  The Prism registry's decisions, as its kernel answers them. The registry's
  JavaScript fetches and writes; what is decided is decided here, and proved.

  A request is `keep <position> <view> <index>`, each field six digits: the
  snapshot's place among the earlier ones (1 is the newest), and 1 where the
  file is the bytes its name says (the store view by SHA-256, the canonical
  index by BLAKE3). The answer is keep or drop.

  A request is also `name <own> <verified> <held>`, each field six digits,
  asked of each app that claims a name `<owner>/<repository>`, in the index's
  order: 1 where the app is that repository's own (0 where it is a fork of
  it), 1 where every example of the app gives its recorded answer, and what
  holds the name so far (0 nothing, 1 a fork, 2 the repository's own). The
  answer is take or pass; the last app answered take is the one the name
  resolves to.

  @REG-01 @build
  Scenario: An altered snapshot is never kept
    Given the model in app/src/App.lex.tex
    When prism-code check has Lean's kernel prove App.an_altered_snapshot_is_never_kept
    Then a snapshot whose view or index is not its name's bytes is answered drop
    And prism-code build replays keep 000002 000000 000001, answered drop

  @REG-02 @build
  Scenario: Eight earlier snapshots at most, and every intact one of them
    Given the model in app/src/App.lex.tex
    When prism-code check has Lean's kernel prove App.no_more_than_the_maximum_are_kept and App.an_intact_snapshot_within_the_maximum_is_kept
    Then position 8 intact is answered keep and position 9 intact is answered drop
    And prism-code build replays keep 000008 000001 000001, answered keep

  @REG-03 @build @rejects
  Scenario: A malformed request is refused
    Given the model in app/src/App.lex.tex
    When prism-code check has Lean's kernel prove App.accepts_exactly_a_request
    Then a request that is not keep or name and three six-digit fields is answered invalid request
    And prism-code build replays keep 1 1 1, answered invalid request

  @REG-04 @build
  Scenario: An unverified app never takes a name
    Given the model in app/src/App.lex.tex
    When prism-code check has Lean's kernel prove App.an_unverified_app_never_takes_a_name
    Then an app with an example that does not give its recorded answer is answered pass
    And prism-code build replays name 000001 000000 000000, answered pass

  @REG-05 @build
  Scenario: The repository's own app holds its name against a fork
    Given the model in app/src/App.lex.tex
    When prism-code check has Lean's kernel prove App.a_fork_never_takes_a_held_name and App.the_repository_own_app_takes_its_name and App.nothing_takes_a_name_from_the_repository_own_app
    Then a verified fork is answered take only while nothing holds the name
    And prism-code build replays name 000001 000001 000001, answered take
    And prism-code build replays name 000000 000001 000002, answered pass
