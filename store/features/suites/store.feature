Feature: store

  The Prism App Store's own model, in app/src/: it decides which apps of the
  Prism index are listed and in what order. The page reads the index and asks
  the model; it holds no rule of its own.

  @AS-01 @build
  Scenario: An app is listed exactly when it declares at least one acceptance example and every one passes
    Given the store model in app/src/Contract.lex.tex
    When prism-code check has Lean's kernel prove Contract.listed_needs_every_example, Contract.listed_needs_an_example and Contract.every_pass_is_listed
    Then admit answers listed exactly when the total is above zero and passed equals total
    And prism-code build replays admit 000028 000028 answered listed and admit 000019 000022 answered hidden

  @AS-02 @build
  Scenario: Listed apps are ordered by stars, then by examples, and the order is antisymmetric and ties only identical keys
    Given the store model in app/src/Contract.lex.tex
    When prism-code check has Lean's kernel prove Contract.more_stars_first, Contract.examples_break_star_ties, Contract.order_is_antisymmetric and Contract.tie_only_for_equal_keys
    Then an app with more stars comes first, equal stars fall to more examples, and only identical keys tie
    And prism-code build replays order requests answered first, second and tie

  @AS-03 @build @rejects
  Scenario: The store answers invalid request to a request that is not 19 or 33 bytes, an admit or order word and six-digit fields
    Given the store model in app/src/Contract.lex.tex
    When prism-code check has Lean's kernel prove Contract.accepts_exactly_a_request
    Then a request is accepted only at 19 or 33 bytes
    And prism-code build replays an empty request, short fields, a letter in a field, a wrong word and a wrong length, each answered invalid request
