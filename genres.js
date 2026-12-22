// Genre song lists. One song per line: year | title | artist; second artist
// The year is the first release (single or album, whichever came first) of that artist's own recording.
export const GENRES = [
  { id: 'rock', name: 'Rock', songs: `
1957 | Jailhouse Rock | Elvis Presley
1958 | Johnny B. Goode | Chuck Berry
1964 | You Really Got Me | The Kinks
1964 | The House of the Rising Sun | The Animals
1965 | (I Can't Get No) Satisfaction | The Rolling Stones
1966 | Paint It, Black | The Rolling Stones
1967 | Light My Fire | The Doors
1967 | Purple Haze | Jimi Hendrix
1968 | Born to Be Wild | Steppenwolf
1969 | Fortunate Son | Creedence Clearwater Revival
1969 | Whole Lotta Love | Led Zeppelin
1969 | Come Together | The Beatles
1971 | Stairway to Heaven | Led Zeppelin
1971 | Baba O'Riley | The Who
1972 | Smoke on the Water | Deep Purple
1973 | Dream On | Aerosmith
1974 | Sweet Home Alabama | Lynyrd Skynyrd
1975 | Bohemian Rhapsody | Queen
1975 | Born to Run | Bruce Springsteen
1976 | Hotel California | Eagles
1976 | More Than a Feeling | Boston
1977 | We Will Rock You | Queen
1978 | Sultans of Swing | Dire Straits
1979 | Highway to Hell | AC/DC
1979 | Another Brick in the Wall, Pt. 2 | Pink Floyd
1980 | Back in Black | AC/DC
1981 | Don't Stop Believin' | Journey
1982 | Eye of the Tiger | Survivor
1984 | Born in the U.S.A. | Bruce Springsteen
1984 | Summer of '69 | Bryan Adams
1986 | Livin' on a Prayer | Bon Jovi
1987 | Sweet Child O' Mine | Guns N' Roses
1991 | Smells Like Teen Spirit | Nirvana
1991 | Under the Bridge | Red Hot Chili Peppers
1992 | Killing in the Name | Rage Against the Machine
1994 | Zombie | The Cranberries
1994 | Black Hole Sun | Soundgarden
1995 | Wonderwall | Oasis
1997 | Bitter Sweet Symphony | The Verve
1997 | Everlong | Foo Fighters
1997 | Song 2 | Blur
1999 | Californication | Red Hot Chili Peppers
2001 | How You Remind Me | Nickelback
2003 | Seven Nation Army | The White Stripes
2003 | Mr. Brightside | The Killers
2008 | Sex on Fire | Kings of Leon
2011 | Lonely Boy | The Black Keys
2012 | Radioactive | Imagine Dragons
2013 | Do I Wanna Know? | Arctic Monkeys
2021 | ZITTI E BUONI | Måneskin
` },
  { id: 'pop', name: 'Pop', songs: `
1963 | Be My Baby | The Ronettes
1966 | Good Vibrations | The Beach Boys
1970 | Let It Be | The Beatles
1975 | Mamma Mia | ABBA
1976 | Dancing Queen | ABBA
1982 | Billie Jean | Michael Jackson
1983 | Girls Just Want to Have Fun | Cyndi Lauper
1983 | Sweet Dreams (Are Made of This) | Eurythmics
1983 | Total Eclipse of the Heart | Bonnie Tyler
1984 | Like a Virgin | Madonna
1984 | Wake Me Up Before You Go-Go | Wham!
1984 | Careless Whisper | George Michael
1985 | Everybody Wants to Rule the World | Tears for Fears
1987 | Never Gonna Give You Up | Rick Astley
1987 | I Wanna Dance with Somebody (Who Loves Me) | Whitney Houston
1989 | Like a Prayer | Madonna
1996 | Wannabe | Spice Girls
1997 | Barbie Girl | Aqua
1998 | ...Baby One More Time | Britney Spears
1998 | Believe | Cher
1999 | I Want It That Way | Backstreet Boys
1999 | Genie in a Bottle | Christina Aguilera
2000 | Bye Bye Bye | *NSYNC
2001 | Can't Get You Out of My Head | Kylie Minogue
2002 | Complicated | Avril Lavigne
2003 | Toxic | Britney Spears
2004 | Since U Been Gone | Kelly Clarkson
2006 | SexyBack | Justin Timberlake; Timbaland
2007 | Umbrella | Rihanna; JAY-Z
2008 | Poker Face | Lady Gaga
2008 | I Kissed a Girl | Katy Perry
2010 | Firework | Katy Perry
2010 | Rolling in the Deep | Adele
2011 | Call Me Maybe | Carly Rae Jepsen
2013 | Wrecking Ball | Miley Cyrus
2014 | Shake It Off | Taylor Swift
2014 | Chandelier | Sia
2015 | Love Yourself | Justin Bieber
2017 | Shape of You | Ed Sheeran
2017 | New Rules | Dua Lipa
2018 | thank u, next | Ariana Grande
2019 | bad guy | Billie Eilish
2019 | Blinding Lights | The Weeknd
2019 | Watermelon Sugar | Harry Styles
2021 | drivers license | Olivia Rodrigo
2022 | As It Was | Harry Styles
2022 | Anti-Hero | Taylor Swift
2023 | Flowers | Miley Cyrus
2024 | Espresso | Sabrina Carpenter
2024 | Good Luck, Babe! | Chappell Roan
` },
  { id: 'hiphop', name: 'Hip hop', songs: `
1979 | Rapper's Delight | The Sugarhill Gang
1982 | The Message | Grandmaster Flash & The Furious Five
1986 | Walk This Way | Run–D.M.C.; Aerosmith
1987 | Push It | Salt-N-Pepa
1988 | Straight Outta Compton | N.W.A.
1989 | Fight the Power | Public Enemy
1990 | U Can't Touch This | MC Hammer
1990 | Can I Kick It? | A Tribe Called Quest
1990 | Mama Said Knock You Out | LL COOL J
1992 | Jump Around | House of Pain
1992 | Jump | Kris Kross
1992 | Baby Got Back | Sir Mix-A-Lot
1993 | Insane in the Brain | Cypress Hill
1993 | C.R.E.A.M. | Wu-Tang Clan
1994 | Juicy | The Notorious B.I.G.
1994 | Regulate | Warren G; Nate Dogg
1994 | Sabotage | Beastie Boys
1995 | Gangsta's Paradise | Coolio; L.V.
1995 | California Love | 2Pac; Dr. Dre; Roger
1996 | Ready or Not | Fugees
1998 | Changes | 2Pac; Talent
1998 | Doo Wop (That Thing) | Lauryn Hill
1999 | Still D.R.E. | Dr. Dre; Snoop Dogg
2000 | The Real Slim Shady | Eminem
2000 | Ms. Jackson | OutKast
2001 | Get Ur Freak On | Missy Elliott
2002 | Lose Yourself | Eminem
2002 | Work It | Missy Elliott
2002 | Hot in Herre | Nelly
2003 | In da Club | 50 Cent
2003 | Hey Ya! | OutKast
2003 | X Gon' Give It to Ya | DMX
2004 | Drop It Like It's Hot | Snoop Dogg; Pharrell Williams
2005 | Gold Digger | Kanye West; Jamie Foxx
2007 | Stronger | Kanye West
2007 | Low | Flo Rida; T-Pain
2009 | Empire State of Mind | JAY-Z; Alicia Keys
2012 | Thrift Shop | Macklemore & Ryan Lewis; Wanz
2015 | Hotline Bling | Drake
2016 | goosebumps | Travis Scott
2017 | HUMBLE. | Kendrick Lamar
2017 | Bodak Yellow | Cardi B
2017 | rockstar | Post Malone; 21 Savage
2018 | God's Plan | Drake
2018 | SICKO MODE | Travis Scott
2018 | This Is America | Childish Gambino
2020 | WAP | Cardi B; Megan Thee Stallion
2021 | INDUSTRY BABY | Lil Nas X; Jack Harlow
2023 | Paint The Town Red | Doja Cat
2024 | Not Like Us | Kendrick Lamar
` },
  { id: 'dance', name: 'Dance', songs: `
1983 | Blue Monday | New Order
1989 | Pump Up the Jam | Technotronic
1989 | Ride on Time | Black Box
1990 | Vogue | Madonna
1990 | The Power | Snap!
1991 | Gypsy Woman (She's Homeless) | Crystal Waters
1991 | Finally | CeCe Peniston
1992 | Rhythm Is a Dancer | Snap!
1993 | What Is Love | Haddaway
1993 | Mr. Vain | Culture Beat
1993 | No Limit | 2 Unlimited
1995 | Children | Robert Miles
1995 | Insomnia | Faithless
1996 | Freed from Desire | Gala
1996 | Firestarter | The Prodigy
1997 | Around the World | Daft Punk
1998 | Music Sounds Better with You | Stardust
1998 | Praise You | Fatboy Slim
1999 | Sandstorm | Darude
1999 | Hey Boy Hey Girl | The Chemical Brothers
2000 | One More Time | Daft Punk
2000 | Lady (Hear Me Tonight) | Modjo
2002 | Satisfaction | Benny Benassi; The Biz
2003 | Dragostea Din Tei | O-Zone
2004 | Call on Me | Eric Prydz
2005 | Hung Up | Madonna
2007 | D.A.N.C.E. | Justice
2009 | I Gotta Feeling | Black Eyed Peas
2009 | Alors on danse | Stromae
2010 | Barbra Streisand | Duck Sauce
2010 | We No Speak Americano | Yolanda Be Cool; DCUP
2010 | Scary Monsters and Nice Sprites | Skrillex
2011 | Levels | Avicii
2011 | Titanium | David Guetta; Sia
2011 | We Found Love | Rihanna; Calvin Harris
2011 | Party Rock Anthem | LMFAO; Lauren Bennett; GoonRock
2012 | Don't You Worry Child | Swedish House Mafia; John Martin
2012 | Latch | Disclosure; Sam Smith
2013 | Wake Me Up | Avicii; Aloe Blacc
2013 | Animals | Martin Garrix
2015 | Lean On | Major Lazer; DJ Snake; MØ
2015 | Faded | Alan Walker
2016 | Closer | The Chainsmokers; Halsey
2016 | This Is What You Came For | Calvin Harris; Rihanna
2018 | Happier | Marshmello; Bastille
2019 | Piece of Your Heart | MEDUZA; Goodboys
2020 | Head & Heart | Joel Corry; MNEK
2022 | I'm Good (Blue) | David Guetta; Bebe Rexha
2022 | BREAK MY SOUL | Beyoncé
2023 | Padam Padam | Kylie Minogue
` },
  { id: 'metal', name: 'Metal', songs: `
1970 | Paranoid | Black Sabbath
1970 | Iron Man | Black Sabbath
1980 | Ace of Spades | Motörhead
1980 | Breaking the Law | Judas Priest
1980 | Crazy Train | Ozzy Osbourne
1982 | Run to the Hills | Iron Maiden
1982 | The Number of the Beast | Iron Maiden
1983 | Holy Diver | Dio
1983 | Rainbow in the Dark | Dio
1984 | We're Not Gonna Take It | Twisted Sister
1984 | Rock You Like a Hurricane | Scorpions
1986 | Master of Puppets | Metallica
1986 | Raining Blood | Slayer
1989 | Kickstart My Heart | Mötley Crüe
1989 | Poison | Alice Cooper
1989 | Youth Gone Wild | Skid Row
1990 | Painkiller | Judas Priest
1990 | Cowboys from Hell | Pantera
1991 | Enter Sandman | Metallica
1991 | No More Tears | Ozzy Osbourne
1992 | Walk | Pantera
1992 | Symphony of Destruction | Megadeth
1995 | More Human than Human | White Zombie
1996 | Roots Bloody Roots | Sepultura
1996 | The Beautiful People | Marilyn Manson
1997 | Du hast | Rammstein
1998 | Freak on a Leash | Korn
1998 | Dragula | Rob Zombie
1999 | Break Stuff | Limp Bizkit
2000 | In the End | Linkin Park
2000 | Last Resort | Papa Roach
2000 | Down with the Sickness | Disturbed
2000 | Change (In the House of Flies) | Deftones
2000 | Rollin' (Air Raid Vehicle) | Limp Bizkit
2001 | Chop Suey! | System Of A Down
2001 | Bodies | Drowning Pool
2001 | Sonne | Rammstein
2001 | Schism | TOOL
2003 | Numb | Linkin Park
2003 | Bring Me to Life | Evanescence
2004 | Duality | Slipknot
2004 | Nemo | Nightwish
2005 | B.Y.O.B. | System Of A Down
2005 | Bat Country | Avenged Sevenfold
2006 | Animal I Have Become | Three Days Grace
2008 | Psychosocial | Slipknot
2009 | Monster | Skillet
2013 | Hail to the King | Avenged Sevenfold
2013 | Can You Feel My Heart | Bring Me The Horizon
2016 | Square Hammer | Ghost
2019 | Mary on a Cross | Ghost
` },
  { id: 'rnb', name: 'R&B and soul', songs: `
1957 | You Send Me | Sam Cooke
1960 | Georgia on My Mind | Ray Charles
1961 | Stand by Me | Ben E. King
1961 | Hit the Road Jack | Ray Charles
1964 | My Girl | The Temptations
1964 | Baby Love | The Supremes
1965 | I Got You (I Feel Good) | James Brown & The Famous Flames
1965 | I Can't Help Myself (Sugar Pie, Honey Bunch) | Four Tops
1966 | When a Man Loves a Woman | Percy Sledge
1967 | Respect | Aretha Franklin
1967 | Ain't No Mountain High Enough | Marvin Gaye; Tammi Terrell
1968 | (Sittin' On) The Dock of the Bay | Otis Redding
1969 | I Want You Back | The Jackson 5
1971 | What's Going On | Marvin Gaye
1971 | Ain't No Sunshine | Bill Withers
1971 | Let's Stay Together | Al Green
1972 | Superstition | Stevie Wonder
1972 | Lean on Me | Bill Withers
1972 | Papa Was a Rollin' Stone | The Temptations
1973 | Killing Me Softly with His Song | Roberta Flack
1984 | Smooth Operator | Sade
1990 | Poison | Bell Biv DeVoe
1992 | I Will Always Love You | Whitney Houston
1992 | End of the Road | Boyz II Men
1994 | Waterfalls | TLC
1995 | Fantasy | Mariah Carey
1995 | This Is How We Do It | Montell Jordan
1996 | No Diggity | Blackstreet; Dr. Dre; Queen Pen
1996 | Killing Me Softly With His Song | Fugees
1996 | Return of the Mack | Mark Morrison
1996 | Un-Break My Heart | Toni Braxton
1998 | The Boy Is Mine | Brandy; Monica
1999 | No Scrubs | TLC
1999 | Say My Name | Destiny's Child
2000 | Try Again | Aaliyah
2001 | Fallin' | Alicia Keys
2001 | Family Affair | Mary J. Blige
2002 | Dilemma | Nelly; Kelly Rowland
2003 | Crazy in Love | Beyoncé; JAY-Z
2003 | If I Ain't Got You | Alicia Keys
2004 | Yeah! | USHER; Lil Jon; Ludacris
2005 | We Belong Together | Mariah Carey
2006 | Rehab | Amy Winehouse
2006 | Back to Black | Amy Winehouse
2006 | Crazy | Gnarls Barkley
2013 | All of Me | John Legend
2016 | Location | Khalid
2016 | Redbone | Childish Gambino
2021 | Leave The Door Open | Bruno Mars; Anderson .Paak; Silk Sonic
2022 | Kill Bill | SZA
` },
  { id: 'indie', name: 'Indie', songs: `
1980 | Love Will Tear Us Apart | Joy Division
1983 | This Charming Man | The Smiths
1986 | There Is a Light That Never Goes Out | The Smiths
1987 | Just Like Heaven | The Cure
1988 | Where Is My Mind? | Pixies
1989 | Here Comes Your Man | Pixies
1989 | I Wanna Be Adored | The Stone Roses
1991 | Losing My Religion | R.E.M.
1992 | Creep | Radiohead
1992 | Friday I'm in Love | The Cure
1993 | Loser | Beck
1994 | Girls & Boys | Blur
1995 | Common People | Pulp
1997 | Karma Police | Radiohead
2001 | Last Nite | The Strokes
2001 | Clint Eastwood | Gorillaz
2003 | Reptilia | The Strokes
2003 | Maps | Yeah Yeah Yeahs
2003 | Such Great Heights | The Postal Service
2004 | Take Me Out | Franz Ferdinand
2004 | Float On | Modest Mouse
2005 | Feel Good Inc. | Gorillaz
2005 | I Bet You Look Good on the Dancefloor | Arctic Monkeys
2006 | Young Folks | Peter Bjorn and John; Victoria Bergsman
2007 | 505 | Arctic Monkeys
2007 | Electric Feel | MGMT
2007 | 1234 | Feist
2008 | A-Punk | Vampire Weekend
2008 | Walking on a Dream | Empire of the Sun
2008 | Dog Days Are Over | Florence + The Machine
2009 | Lisztomania | Phoenix
2010 | Pumped Up Kicks | Foster The People
2010 | What You Know | Two Door Cinema Club
2011 | Midnight City | M83
2011 | Video Games | Lana Del Rey
2011 | Little Talks | Of Monsters and Men
2011 | Somebody That I Used to Know | Gotye; Kimbra
2012 | Sweater Weather | The Neighbourhood
2012 | Breezeblocks | alt-J
2012 | Ho Hey | The Lumineers
2013 | Riptide | Vance Joy
2013 | Chocolate | The 1975
2015 | The Night We Met | Lord Huron
2015 | The Less I Know the Better | Tame Impala
2019 | Are You Bored Yet? | Wallows; Clairo
2020 | Heat Waves | Glass Animals
2021 | Chaise Longue | Wet Leg
2022 | Bad Habit | Steve Lacy
2022 | End of Beginning | Djo
2023 | My Love Mine All Mine | Mitski
` },
  { id: 'latin', name: 'Latin', songs: `
1958 | La Bamba | Ritchie Valens
1964 | The Girl from Ipanema | Stan Getz; João Gilberto; Astrud Gilberto
1966 | Mas que nada | Sergio Mendes & Brasil '66
1970 | Oye Como Va | Santana
1987 | Bamboléo | Gipsy Kings
1989 | Lambada | Kaoma
1992 | Como La Flor | Selena
1994 | Bidi Bidi Bom Bom | Selena
1997 | Corazón Partío | Alejandro Sanz
1998 | Suavemente | Elvis Crespo
1998 | La Vida Es Un Carnaval | Celia Cruz
1998 | Clandestino | Manu Chao
1999 | Livin' la Vida Loca | Ricky Martin
1999 | Bailamos | Enrique Iglesias
1999 | Smooth | Santana; Rob Thomas
2001 | Whenever, Wherever | Shakira
2001 | Me gustas tú | Manu Chao
2002 | A Dios le Pido | Juanes
2002 | Aserejé | Las Ketchup
2002 | Obsesión | Aventura
2004 | Gasolina | Daddy Yankee
2004 | La Camisa Negra | Juanes
2005 | Rakata | Wisin & Yandel
2006 | Hips Don't Lie | Shakira; Wyclef Jean
2010 | Danza Kuduro | Don Omar; Lucenzo
2011 | Ai Se Eu Te Pego | Michel Teló
2013 | Propuesta Indecente | Romeo Santos
2013 | Vivir Mi Vida | Marc Anthony
2014 | Bailando | Enrique Iglesias; Descemer Bueno; Gente De Zona
2016 | Hasta el Amanecer | Nicky Jam
2017 | Despacito | Luis Fonsi; Daddy Yankee
2017 | Mi Gente | J Balvin; Willy William
2017 | Havana | Camila Cabello; Young Thug
2017 | Felices los 4 | Maluma
2017 | Échame La Culpa | Luis Fonsi; Demi Lovato
2018 | MALAMENTE | ROSALÍA
2018 | Taki Taki | DJ Snake; Selena Gomez; Ozuna; Cardi B
2019 | Tusa | KAROL G; Nicki Minaj
2020 | DÁKITI | Bad Bunny; JHAYCO
2020 | Hawái | Maluma
2020 | telepatía | Kali Uchis
2021 | Pepas | Farruko
2021 | Todo De Ti | Rauw Alejandro
2022 | Tití Me Preguntó | Bad Bunny
2022 | Quevedo: Bzrp Music Sessions, Vol. 52 | Bizarrap; Quevedo
2022 | DESPECHÁ | ROSALÍA
2022 | La Bachata | Manuel Turizo
2023 | Ella Baila Sola | Eslabon Armado; Peso Pluma
2024 | Si Antes Te Hubiera Conocido | KAROL G
2024 | Gata Only | FloyyMenor; Cris MJ
` },
  { id: 'disco', name: 'Disco and funk', songs: `
1972 | Love Train | The O'Jays
1974 | Kung Fu Fighting | Carl Douglas
1974 | Lady Marmalade | Labelle
1975 | That's the Way (I Like It) | KC & The Sunshine Band
1975 | Get Down Tonight | KC & The Sunshine Band
1975 | The Hustle | Van McCoy
1976 | Play That Funky Music | Wild Cherry
1976 | Disco Inferno | The Trammps
1976 | Car Wash | Rose Royce
1976 | Daddy Cool | Boney M.
1977 | Stayin' Alive | Bee Gees
1977 | Night Fever | Bee Gees
1977 | I Feel Love | Donna Summer
1977 | Brick House | Commodores
1977 | Best of My Love | The Emotions
1977 | Yes Sir, I Can Boogie | Baccara
1978 | September | Earth, Wind & Fire
1978 | I Will Survive | Gloria Gaynor
1978 | Le Freak | CHIC
1978 | Y.M.C.A. | Village People
1978 | Rasputin | Boney M.
1978 | Heart of Glass | Blondie
1978 | Blame It on the Boogie | The Jacksons
1979 | Don't Stop 'Til You Get Enough | Michael Jackson
1979 | Rock with You | Michael Jackson
1979 | Hot Stuff | Donna Summer
1979 | Good Times | CHIC
1979 | We Are Family | Sister Sledge
1979 | Ain't No Stoppin' Us Now | McFadden & Whitehead
1979 | Ring My Bell | Anita Ward
1979 | Gimme! Gimme! Gimme! (A Man After Midnight) | ABBA
1980 | Celebration | Kool & The Gang
1980 | Upside Down | Diana Ross
1981 | Get Down On It | Kool & The Gang
1981 | Let's Groove | Earth, Wind & Fire
1981 | Super Freak | Rick James
1982 | 1999 | Prince
1986 | Kiss | Prince
1986 | Word Up! | Cameo
1996 | Virtual Insanity | Jamiroquai
2001 | Murder on the Dancefloor | Sophie Ellis-Bextor
2013 | Get Lucky | Daft Punk; Pharrell Williams; Nile Rodgers
2014 | Uptown Funk | Mark Ronson; Bruno Mars
2016 | 24K Magic | Bruno Mars
2019 | Juice | Lizzo
2019 | Don't Start Now | Dua Lipa
2019 | Say So | Doja Cat
2022 | About Damn Time | Lizzo
2023 | Dance The Night | Dua Lipa
` },
  { id: 'country', name: 'Country', songs: `
1950 | Tennessee Waltz | Patti Page
1951 | Hey, Good Lookin' | Hank Williams
1953 | Your Cheatin' Heart | Hank Williams
1955 | Sixteen Tons | Tennessee Ernie Ford
1956 | I Walk the Line | Johnny Cash
1959 | El Paso | Marty Robbins
1959 | Big Iron | Marty Robbins
1961 | Crazy | Patsy Cline
1963 | Ring of Fire | Johnny Cash
1965 | King of the Road | Roger Miller
1968 | Stand by Your Man | Tammy Wynette
1971 | Take Me Home, Country Roads | John Denver
1973 | Jolene | Dolly Parton
1975 | Rhinestone Cowboy | Glen Campbell
1978 | The Gambler | Kenny Rogers
1978 | Mammas Don't Let Your Babies Grow Up to Be Cowboys | Waylon Jennings; Willie Nelson
1979 | The Devil Went Down to Georgia | The Charlie Daniels Band
1980 | 9 to 5 | Dolly Parton
1980 | On the Road Again | Willie Nelson
1987 | Forever and Ever, Amen | Randy Travis
1988 | Copperhead Road | Steve Earle
1991 | Boot Scootin' Boogie | Brooks & Dunn
1992 | Achy Breaky Heart | Billy Ray Cyrus
1993 | Should've Been a Cowboy | Toby Keith
1997 | Man! I Feel Like a Woman! | Shania Twain
1997 | That Don't Impress Me Much | Shania Twain
1998 | Wide Open Spaces | The Chicks
1999 | Amazed | Lonestar
2000 | I Hope You Dance | Lee Ann Womack
2003 | It's Five O'Clock Somewhere | Alan Jackson; Jimmy Buffett
2004 | Live Like You Were Dying | Tim McGraw
2004 | Save a Horse (Ride a Cowboy) | Big & Rich
2005 | Before He Cheats | Carrie Underwood
2008 | Love Story | Taylor Swift
2008 | You Belong With Me | Taylor Swift
2009 | Need You Now | Lady A
2012 | Cruise | Florida Georgia Line
2013 | Wagon Wheel | Darius Rucker
2015 | Tennessee Whiskey | Chris Stapleton
2017 | Body Like a Back Road | Sam Hunt
2017 | Meant to Be | Bebe Rexha; Florida Georgia Line
2019 | 10,000 Hours | Dan + Shay; Justin Bieber
2021 | Fancy Like | Walker Hayes
2022 | Something in the Orange | Zach Bryan
2023 | Last Night | Morgan Wallen
2023 | I Remember Everything | Zach Bryan; Kacey Musgraves
2024 | A Bar Song (Tipsy) | Shaboozey
2024 | TEXAS HOLD 'EM | Beyoncé
2024 | I Had Some Help | Post Malone; Morgan Wallen
` },
  { id: 'punk', name: 'Punk', songs: `
1976 | Blitzkrieg Bop | Ramones
1976 | Anarchy in the U.K. | Sex Pistols
1976 | New Rose | The Damned
1976 | Cherry Bomb | The Runaways
1977 | God Save the Queen | Sex Pistols
1977 | Lust for Life | Iggy Pop
1977 | The Passenger | Iggy Pop
1977 | Ça plane pour moi | Plastic Bertrand
1978 | I Wanna Be Sedated | Ramones
1978 | Ever Fallen in Love (With Someone You Shouldn't've) | Buzzcocks
1978 | Teenage Kicks | The Undertones
1978 | One Way or Another | Blondie
1979 | London Calling | The Clash
1980 | Holiday in Cambodia | Dead Kennedys
1980 | Bad Reputation | Joan Jett
1982 | Should I Stay or Should I Go | The Clash
1982 | Town Called Malice | The Jam
1983 | Blister in the Sun | Violent Femmes
1994 | Basket Case | Green Day
1994 | Self Esteem | The Offspring
1995 | Time Bomb | Rancid
1995 | Just a Girl | No Doubt
1996 | What I Got | Sublime
1998 | Pretty Fly (For A White Guy) | The Offspring
1999 | All the Small Things | blink-182
1999 | What's My Age Again? | blink-182
1999 | My Own Worst Enemy | Lit
2000 | Teenage Dirtbag | Wheatus
2000 | Hate to Say I Told You So | The Hives
2001 | Fat Lip | Sum 41
2001 | In Too Deep | Sum 41
2001 | The Middle | Jimmy Eat World
2002 | The Anthem | Good Charlotte
2002 | Sk8er Boi | Avril Lavigne
2003 | Ocean Avenue | Yellowcard
2004 | American Idiot | Green Day
2004 | I'm Not Okay (I Promise) | My Chemical Romance
2005 | Sugar, We're Goin Down | Fall Out Boy
2005 | Dirty Little Secret | The All-American Rejects
2005 | I Write Sins Not Tragedies | Panic! At The Disco
2006 | Welcome to the Black Parade | My Chemical Romance
2007 | Misery Business | Paramore
2008 | Savior | Rise Against
2020 | my ex's best friend | Machine Gun Kelly; blackbear
2021 | good 4 u | Olivia Rodrigo
` },
  { id: 'kpop', name: 'K-pop', songs: `
2007 | Tell Me | Wonder Girls
2008 | Nobody | Wonder Girls
2009 | Gee | Girls' Generation
2009 | Sorry, Sorry | SUPER JUNIOR
2009 | Ring Ding Dong | SHINee
2009 | Mister | KARA
2011 | I Am the Best | 2NE1
2011 | Bubble Pop! | HyunA
2012 | Gangnam Style | PSY
2012 | FANTASTIC BABY | BIGBANG
2012 | Electric Shock | f(x)
2013 | Growl | EXO
2013 | Crooked | G-DRAGON
2014 | Eyes, Nose, Lips | TAEYANG
2014 | Touch My Body | SISTAR
2015 | BANG BANG BANG | BIGBANG
2016 | TT | TWICE
2016 | VERY NICE | SEVENTEEN
2017 | Red Flavor | Red Velvet
2017 | Gashina | SUNMI
2018 | LOVE SCENARIO | iKON
2018 | BBoom BBoom | MOMOLAND
2018 | DDU-DU DDU-DU | BLACKPINK
2018 | SOLO | JENNIE
2018 | Love Shot | EXO
2019 | DALLA DALLA | ITZY
2019 | FANCY | TWICE
2019 | HIP | MAMAMOO
2019 | Psycho | Red Velvet
2020 | How You Like That | BLACKPINK
2020 | God's Menu | Stray Kids
2020 | Dynamite | BTS
2021 | Celebrity | IU
2021 | Butter | BTS
2021 | Next Level | aespa
2021 | MONEY | LISA
2022 | TOMBOY | (G)I-DLE
2022 | LOVE DIVE | IVE
2022 | Hype Boy | NewJeans
2022 | After LIKE | IVE
2022 | ANTIFRAGILE | LE SSERAFIM
2023 | Cupid | FIFTY FIFTY
2023 | Like Crazy | Jimin
2023 | Queencard | (G)I-DLE
2023 | Super Shy | NewJeans
2023 | Seven | Jung Kook; Latto
2024 | Magnetic | ILLIT
2024 | SHEESH | BABYMONSTER
2024 | Supernova | aespa
2024 | APT. | ROSÉ; Bruno Mars
2025 | like JENNIE | JENNIE
2025 | Golden | HUNTR/X; EJAE; AUDREY NUNA; REI AMI
2025 | Soda Pop | Saja Boys
` },
];
