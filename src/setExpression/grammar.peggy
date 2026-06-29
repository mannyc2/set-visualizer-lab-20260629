{
  // Grammar contract for the hand-written parser in parser.ts.
  // The implementation keeps parsing fully typed while tests enforce this grammar.
}

Start = _ Union _

Union = Xor (_ ("∪" / "|" / "or"i / "cup"i / "union"i) _ Xor)*
Xor = Difference (_ ("△" / "xor"i / "symmetric"i __ "difference"i) _ Difference)*
Difference = Intersection (_ ("\\" / "-" / "minus"i / "except"i / "difference"i) _ Intersection)*
Intersection = Complement (_ ("∩" / "&" / "and"i / "cap"i / "intersection"i) _ Complement)*
Complement = ("not"i / "complement"i / "¬" / "!") _ Complement / Primary (_ ("^c" / "'" / "ᶜ"))*
Primary = Set / Universe / Empty / "(" _ Union _ ")"
Set = "A"i / "B"i / "C"i
Universe = "Ω" / "U"i / "Omega"i / "S"i / "sample"i __ "space"i
Empty = "∅" / "empty"i

_ = [ \t\r\n]*
__ = [ \t\r\n]+
