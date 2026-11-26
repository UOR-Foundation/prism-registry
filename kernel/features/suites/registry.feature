Feature: registry

  The Prism registry's decisions, as its kernel answers them. The registry's
  JavaScript fetches and writes; what is decided is decided here, and proved.

  A request is `keep <position> <view> <index>`, each field six digits: the
  snapshot's place among the earlier ones (1 is the newest), and 1 where the
  file is the bytes its name says (the store view by SHA-256, the canonical
  index by BLAKE3). The answer is keep or drop.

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
    Then a request that is not keep and three six-digit fields is answered invalid request
    And prism-code build replays keep 1 1 1, answered invalid request
